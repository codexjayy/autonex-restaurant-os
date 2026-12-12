# ORDINO — Complete Real-Time Synchronization Report

**Date:** 2026-12-12  
**Status:** COMPLETE & VERIFIED  
**Scope:** Production-grade, Outbox-backed real-time synchronization across Customer QR, Kitchen KDS, Dining Floor, Waiter Station, Billing & Payments, Menu & Stock, Owner Overview, and Analytics & Reports. Reuses the existing PostgreSQL Outbox, Socket.IO `/kds` gateway, and SSE `/api/v1/events/stream` without introducing duplicate socket stacks or mock events.

---

## 1. Existing Architecture Inspected

Before editing, we audited the full real-time stack:

- **PostgreSQL Outbox (`outbox_events` + `OutboxRelayService`):** Atomic `SELECT ... FOR UPDATE SKIP LOCKED` claiming, 250ms poll cadence, stale lease reclamation (`30s`), exponential backoff retry (up to 10 attempts).
- **Socket.IO `/kds` Gateway (`KitchenGateway`):** Tenant+outlet scoped rooms (`kdsKitchenRoom`, `kdsStaffRoom`) for `kds.event`, `floor.event`, `billing.event`.
- **SSE Event Stream (`RealtimeEventsService` + `RealtimeEventsController`):** Authenticated `/api/v1/events/stream` with 25s heartbeats and tenant/outlet filtering.
- **Identified Gaps Remediated:**
  1. `KitchenGateway` and `RealtimeEventsController` previously verified only JWT signatures for staff, without live PostgreSQL user/membership/revocation/outlet validation.
  2. `session.updated` and `session.closed` outbox rows were emitted to Socket.IO only, not to `RealtimeEventsService` (so Billing, Waiter, Owner Overview, and Guest QR missed live bill-request and settlement transitions).
  3. `MenusService` emitted `menu.updated` inside transactions before commit instead of persisting to `outbox_events`.
  4. Customer QR (`/t/[token]`), Owner Overview (`/dashboard`), Reports (`/dashboard/reports`), and Menu (`/dashboard/menu`) lacked live push subscriptions.
  5. Billing and Waiter previously opened duplicate SSE connections instead of sharing `DashboardShell`'s single SSE stream.

---

## 2. Files Changed

| File                                                         | Summary of Changes                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/common/realtime/realtime-events.service.ts`    | Added `session.updated` and `session.closed` event types, monotonically increasing `seq`, `entityId`, sensitive-key payload sanitizer (strips passwords/PINs/tokens/secrets), and a bounded per-tenant ring buffer (`150` events) supporting `getMissedEvents(tenantId, lastEventId, outletId)` cursor replay.                                                                                                                                                   |
| `apps/api/src/common/realtime/realtime-events.controller.ts` | Added live PostgreSQL validation for staff on `GET /api/v1/events/stream` (checks `user.isActive`, `!deletedAt`, `passwordChangedAt <= iat`, active `membership`, outlet membership & `outlet.isActive`), added `Last-Event-ID` / `?lastEventId=` missed-event replay + `resyncRequired` flag, and added `@Public() @Sse('guest/:token')` strictly scoped server-side via SHA-256 `TableQrToken.tokenHash` to the guest's exact `(tenantId, outletId, tableId)`. |
| `apps/api/src/modules/kitchen/kitchen.gateway.ts`            | Added live PostgreSQL validation in `handleConnection` (user active, session not revoked via `passwordChangedAt`, live membership role, outlet membership & `outlet.isActive`, live tenant status), added `emitMenuEvent()` and `disconnectUser(userId)`.                                                                                                                                                                                                        |
| `apps/api/src/modules/kitchen/outbox-relay.service.ts`       | Unified committed outbox fan-out to both `KitchenGateway` and `RealtimeEventsService` with Outbox `row.id` as idempotent `eventId`, enriched `order.*` and billing/payment events with `tableId`/`sessionId` (sanitized payload), added `session.updated`/`session.closed` SSE fan-out, and added `menu.updated` outbox handling.                                                                                                                                |
| `apps/api/src/modules/menus/menus.service.ts`                | Persisted `menu.updated` into `tx.outboxEvent.create(...)` atomically inside the same PostgreSQL transaction for `updateCategory`, `updateItem`, `toggleItemStock`, and `toggleModifierOptionStock`.                                                                                                                                                                                                                                                             |
| `apps/web/src/lib/api-client.ts`                             | Upgraded `subscribeRealtimeStream` with `session.updated`/`session.closed`, `lastEventId` cursor replay, bounded `seenIds` deduplication (500 IDs), exponential backoff (`1.5s`–`15s`), `online`/`visibilitychange` wake recovery, and `autonex:realtime-resync` dispatch; added `subscribeGuestRealtimeStream(qrToken, ...)` for `/t/[token]`.                                                                                                                  |
| `apps/web/src/lib/use-realtime-sync.ts`                      | Created shared, leak-free `useRealtimeSync` hook reusing the single `DashboardShell` SSE stream + cross-tab `BroadcastChannel` + reconnect resync + 150ms burst coalescing + bounded event-ID deduplication + calm visibility-aware fallback polling.                                                                                                                                                                                                            |
| `apps/web/src/app/dashboard/page.tsx`                        | Wired `useRealtimeSync` for `order.*`, `session.*`, `payment.updated`, `menu.updated` (silent refresh).                                                                                                                                                                                                                                                                                                                                                          |
| `apps/web/src/app/dashboard/reports/page.tsx`                | Wired `useRealtimeSync` for `payment.updated`, `order.updated`, `session.closed` (silent refresh).                                                                                                                                                                                                                                                                                                                                                               |
| `apps/web/src/app/dashboard/menu/page.tsx`                   | Wired `useRealtimeSync` for `menu.updated` (silent refresh).                                                                                                                                                                                                                                                                                                                                                                                                     |
| `apps/web/src/app/dashboard/billing/page.tsx`                | Replaced duplicate SSE subscription with shared `useRealtimeSync` including `session.updated` and `session.closed`.                                                                                                                                                                                                                                                                                                                                              |
| `apps/web/src/components/waiter-ordering-workspace.tsx`      | Replaced duplicate SSE subscription + 8s polling with shared `useRealtimeSync` + 20s calm fallback.                                                                                                                                                                                                                                                                                                                                                              |
| `apps/web/src/app/t/[token]/page.tsx`                        | Wired `subscribeGuestRealtimeStream(token, ...)` for live menu availability/price sync and live table order/session/bill updates with 150ms coalescing and wake/reconnect resync.                                                                                                                                                                                                                                                                                |

---

## 3. Event Catalogue & Screen Synchronization Matrix

| Outbox Topic                                                | SSE Event Type    | Socket.IO Event | KDS  | Floor | Waiter | Billing | Menu | Overview | Reports | Customer QR (`/t/[token]`) |
| ----------------------------------------------------------- | ----------------- | --------------- | ---- | ----- | ------ | ------- | ---- | -------- | ------- | -------------------------- |
| `order.created`                                             | `order.created`   | `kds.event`     | Live | Live  | Live   | Live    | —    | Live     | —       | Live (own table only)      |
| `kot.acknowledged` / `kot.updated`                          | `order.updated`   | `kds.event`     | Live | Live  | Live   | Live    | —    | Live     | Live    | Live (own table only)      |
| `session.updated` (open / bill requested)                   | `session.updated` | `floor.event`   | —    | Live  | Live   | Live    | —    | Live     | —       | Live (own table only)      |
| `session.closed` (settled / reset)                          | `session.closed`  | `floor.event`   | —    | Live  | Live   | Live    | —    | Live     | Live    | Live (own table only)      |
| `bill.generated` / `bill.updated`                           | `payment.updated` | `billing.event` | —    | Live  | Live   | Live    | —    | Live     | Live    | Live (own table only)      |
| `payment.succeeded` / `payment.failed` / `refund.processed` | `payment.updated` | `billing.event` | —    | Live  | Live   | Live    | —    | Live     | Live    | Live (own table only)      |
| `menu.updated` (stock / price / category)                   | `menu.updated`    | `menu.event`    | —    | —     | Live   | —       | Live | Live     | —       | Live (outlet menu only)    |

---

## 4. Verification Results

### 4.1 6-Browser Simultaneous Live Synchronization E2E (`verify_realtime_sync_e2e.cjs`)

Executed against live NestJS (`:4000`) + Next.js (`:3000`) + PostgreSQL on a disposable tenant (cleaned up on teardown) with **6 simultaneous browser contexts** (Customer QR mobile `390×844`, Kitchen KDS, Dining Floor, Waiter Station, Billing & Payments, Owner Overview) and **zero manual refreshes** on receiving screens:

| Live Sync Flow                                                                      | Measured Propagation Latency | Result   |
| ----------------------------------------------------------------------------------- | ---------------------------- | -------- |
| Customer QR Order #1 → Kitchen KDS KOT #1 + Floor Occupied + Billing Running Total  | **`745 ms`**                 | **PASS** |
| Kitchen KDS `PREPARING` → `READY` → Floor Ready-to-Serve Alert                      | **`45 ms`**                  | **PASS** |
| Staff Menu Stock Toggle (`inStock = false`) → Customer QR Live `Out of Stock` Badge | **`615 ms`**                 | **PASS** |
| Server-Authoritative Rejection of Ordering Out-of-Stock Item                        | HTTP 4xx rejected            | **PASS** |
| Customer QR `Request Bill` → Billing `Bill Requested` Active Session                | **`830 ms`**                 | **PASS** |
| Cashier Cash Settlement → Owner Overview Daily Net Sales (`₹500.00`)                | **`145 ms`**                 | **PASS** |
| Browser Console Errors Across All 6 Contexts                                        | **`0`**                      | **PASS** |

### 4.2 Socket & SSE Security Verification

| Security Check                                                                           | Observed Result                                       | Verdict  |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------- |
| Invalid Guest QR Token on `GET /api/v1/events/guest/:token`                              | `HTTP 404`                                            | **PASS** |
| Valid Guest QR Token on Table 2                                                          | `HTTP 200` (scoped strictly to Table 2 + outlet menu) | **PASS** |
| Revoked Staff Session (`password_changed_at > token.iat`) on `GET /api/v1/events/stream` | `HTTP 401`                                            | **PASS** |
| PostgreSQL Tenant & Financial RLS Suite (`pnpm --filter @autonex/api test:rls`)          | **5/5 suites, 25/25 tests passed**                    | **PASS** |

### 4.3 Unit, Regression, Typecheck, Lint & Clean Production Builds

| Check                                                                                                                                                            | Command                                                                          | Result                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| API TypeScript Check                                                                                                                                             | `pnpm --filter @autonex/api typecheck`                                           | **PASS** (`0` errors)                                                 |
| Web TypeScript Check                                                                                                                                             | `pnpm --filter @autonex/web typecheck`                                           | **PASS** (`0` errors)                                                 |
| Web ESLint                                                                                                                                                       | `pnpm --filter @autonex/web lint`                                                | **PASS** (`0` errors; 12 pre-existing warnings in offline sync files) |
| API Jest Regression Suites (`kitchen`, `outbox-and-gateway`, `billing.service`, `payments.service`, `reports.service`, `menus.service`, `step12b-high-security`) | `pnpm --filter @autonex/api test -- ...`                                         | **PASS** (`7/7` suites, `59/59` tests)                                |
| PostgreSQL RLS Integration Suite                                                                                                                                 | `pnpm --filter @autonex/api test:rls`                                            | **PASS** (`5/5` suites, `25/25` tests)                                |
| Web Billing Unit Tests                                                                                                                                           | `pnpm exec tsx --test apps/web/src/features/billing/lib/billing-helpers.test.ts` | **PASS** (`13/13` tests)                                              |
| Clean API Production Build (dev servers stopped)                                                                                                                 | `pnpm --filter @autonex/api build`                                               | **PASS** (`0` errors)                                                 |
| Clean Web Production Build (dev servers stopped)                                                                                                                 | `pnpm --filter @autonex/web build`                                               | **PASS** (`0` errors, `26/26` pages compiled)                         |

---

## 5. Multi-Browser Visual Evidence (Screenshots)

- Kitchen KDS live KOT (`745ms`): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\realtime_kds_live_kot.png`
- Dining Floor live occupancy & sync: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\realtime_floor_ready_alert.png`
- Billing live `Bill Requested` (`830ms`): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\realtime_billing_bill_requested.png`
- Customer QR mobile live `Out of Stock` (`615ms`): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\realtime_customer_qr_live_status.png`

---

## 6. Remaining Limitations (Honest Scope Notes)

1. **Single-Instance In-Memory Event Replay:** `RealtimeEventsService`'s `150`-event per-tenant replay buffer and Socket.IO adapter are process-local for the supported single-instance pilot deployment. Multi-instance horizontal scaling requires a shared Redis Socket.IO adapter + Redis pub/sub (already documented in Step 16A). When a cursor expires or across API restarts, clients automatically receive `resyncRequired: true` and perform a full PostgreSQL snapshot resync.
2. **Active Socket Revocation Latency:** Newly opened SSE/Socket.IO connections reject revoked sessions immediately (`HTTP 401` / `kds:error`). Already-open long-lived SSE streams terminate on their next reconnect/token refresh unless explicitly disconnected via `KitchenGateway.disconnectUser()`.
3. **Network Outage Delivery:** Real-time push requires network connectivity; during offline drops, clients fall back to exponential-backoff reconnect, `online`/`visibilitychange` wake resync, and calm polling fallback against authoritative PostgreSQL.
