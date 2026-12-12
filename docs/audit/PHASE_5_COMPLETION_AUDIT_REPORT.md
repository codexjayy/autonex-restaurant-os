# Phase 5 — Formal Completion Audit Report (READ-ONLY)

**Date:** 2026-12-10  
**Project:** AutoNex Restaurant OS (**ORDINO**)  
**Audit Scope:** Read-only completion audit of **Phase 5: Dining Session + Multi-Order (Days 45–63)** cross-checked against `PRD.md`, `plan.md`, `architecture.md`, Phase 3/4/5 audit reports, actual codebase implementation, PostgreSQL schema/migrations, and live test verification.

---

## 1. Executive Summary

Phase 5's core deliverables—PostgreSQL-enforced single-active dining sessions per table, multi-guest/multi-round `ADD-ON` ordering, policy-aware Table PIN / Waiter Approval / frictionless entry, staff pre-preparation edit/cancel with manager override, `SessionsController` RBAC/permission hardening, live backend-connected Floor Dashboard (`/dashboard/floor`) with Ready-to-Serve alerts and `READY → SERVED`, and live Customer Running Bill (`/t/[token]`)—are **implemented and verified passing** in backend unit/security suites, live PostgreSQL RLS integration tests, workspace static checks, and live headless Edge E2E tests.

However, read-only source inspection and execution auditing identified **1 High-severity schema/FK defect**, **2 Medium-severity functional/concurrency gaps**, and **several Low/evidence limitations**:

1. **HIGH (`AuditLog.actorUserId` FK Violation on Guest/Webhook Flows):** The issue flagged in Step 3 is **wider and structurally deeper** than documented. Both Phase 6's `BillingService.generateOrGetCustomerBill` (`POST /api/v1/public/qr/:token/bill`, called by the `/t/[token]` `"Request Bill"` button) **and Phase 5's own `SessionsService.lockSessionForCheckoutCustomer`** (`POST /api/v1/public/qr/:token/request-bill`), plus three guest methods and two webhook paths in `PaymentsService`, pass non-`users` UUIDs (`guest.id` or `tenantId`) into `AuditLog.actorUserId`. Because `audit_logs.actor_user_id` is `UUID NOT NULL` with `FOREIGN KEY REFERENCES users(id) ON DELETE RESTRICT`, **customer-initiated bill request and public QR billing fail in live PostgreSQL with HTTP 400 (`P2003`)**. Passing `actorUserId: null` without a schema migration is also invalid under `NOT NULL`.
2. **MEDIUM (Partial Single-Item Cancellation Hidden on KDS & Printed KOT):** To satisfy PostgreSQL's `CHECK ("quantity" > 0)` constraint, `SessionsService.modifyOrderItems` preserves original `quantity > 0` when cancelling an individual `OrderItem` (`status = 'CANCELLED'`, `lineTotalPaise = 0`). Running Bill, Waiter Station, and `BillingService` handle `status === 'CANCELLED'` properly, **but `/dashboard/kds`, `KotPrintModal`, and the QR Order Placed card render `ticket.items` without checking `item.status === 'CANCELLED'`**. Whole-KOT cancellation removes tickets cleanly, whereas partial cancellation of 1 item on a multi-item KOT still displays that cancelled dish on kitchen screens/printouts.
3. **MEDIUM (Concurrent First-Order Different-Key Race Handling):** `OrderingService.openTableSession` gracefully recovers from PostgreSQL `uq_active_session_per_table` (`P2002`) races. By contrast, `OrderingService.placeCustomerOrder` and `placeStaffOrder` only recover `P2002` by querying `idempotencyKey`, so two _different_ callers racing concurrently with distinct `Idempotency-Key`s on an `AVAILABLE` table will see `uq_active_session_per_table` block a second session (DB integrity holds) while the second caller receives HTTP `409 Conflict` instead of transparently attaching to the winner session—and no live concurrent Postgres race test was run.

Because staff-side session locking (`POST /sessions/:id/request-bill` using `ctx.userId`), all Dining Floor + Ready-to-Serve workflows, Pre-Prep Order Edit/Cancel, and Customer Multi-Round Running Bill (`Order More`, item/round display, totals/taxes) work end-to-end, while customer self-service bill checkout (`Request Bill → Dynamic UPI QR`) belongs primarily to **Phase 6 (`plan.md:142`)**, Phase 5 receives the formal verdict:

> **VERDICT: COMPLETE WITH NON-BLOCKING GAPS**  
> _(Mandatory Phase 6 Step 1 remediation gate required for `audit_logs` schema/FK before customer billing/payments sign-off.)_

---

## 2. Requirement-by-Requirement Verification Matrix

Cross-checked against `plan.md` (lines 115–135), `PRD.md` (lines 32–54, 59–66, 92, 108–111), and `architecture.md` (lines 45–66, 114–116):

| Requirement (`plan.md` / `PRD.md` / `architecture.md`)                                                  | Verification Status   | Verified Source Evidence & Runtime Behavior                                                                                                                                                                         |
| :------------------------------------------------------------------------------------------------------ | :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`dining_sessions` (`ACTIVE`, `BILL_REQUESTED`, `SETTLED`, `CLOSED`) + `uq_active_session_per_table`** | **Verified**          | `prisma/schema.prisma:925-963`; `prisma/migrations/20261111000200_phase3_ordering_and_sessions/migration.sql:138` (`UNIQUE (tenant_id, table_id) WHERE status <> 'CLOSED'`).                                        |
| **Auto-open session on first customer/waiter order & link repeat QR scans**                             | **Verified**          | `OrderingService.placeStaffOrder` (`ordering.service.ts:944-989`), `placeCustomerOrder` (`1286-1334`), `openTableSession` (`659-765`), `joinSessionViaQr` (`1031-1117`).                                            |
| **Round 2+ KOTs auto-tagged `ADD-ON` & single running session**                                         | **Verified**          | `OrderingService.executePlaceOrderTx` (`ordering.service.ts:342-349`): counts non-cancelled orders in session; `roundNumber = activeOrdersCount + 1`, `isAddOn = roundNumber > 1`.                                  |
| **Optional Waiter-Approve / 4-digit Table PIN guard (15m TTL) + frictionless toggle**                   | **Verified**          | `TablesService.resolvePublicQr` (`tables.service.ts:1062-1072`), `OrderingService.joinSessionViaQr` (`1055-1080`), `/t/[token]/page.tsx:864-965`; verified via live QR E2E.                                         |
| **Cancel/edit lock once KOT hits `PREPARING` (Cashier/Manager/Owner override)**                         | **Verified**          | `SessionsService.modifyOrderItems` (`sessions.service.ts:349-375`): `READY`/`SERVED`/`CANCELLED` blocked (`409`); `PREPARING` requires `OWNER`/`MANAGER`/`CASHIER` (`403`) + reason >= 3 chars (`400`).             |
| **Waiter / Counter Live Table Floor View (`Available`, `Occupied`, `Bill Requested` + Ready alerts)**   | **Verified**          | `apps/web/src/app/dashboard/floor/page.tsx:1-979`, `floor-sync.ts:31-115`, `use-floor-data.ts:1-43`. Zero mock data remains; live E2E passed.                                                                       |
| **Ready-to-Serve `READY → SERVED` permission-aware staff workflow**                                     | **Verified**          | `floor/page.tsx:384-412,534-603`, `floor-sync.ts:79-120` (`Permissions.KITCHEN_UPDATE`), `KitchenController.transitionStatus` (`kitchen.controller.ts:53-63`).                                                      |
| **Customer Live Running Bill view (all rounds + `"Order More"`)**                                       | **Verified**          | `apps/web/src/app/t/[token]/page.tsx:1694-2144`: displays Round 1 + `Round 2 (Add-On)`, modifiers, cancelled lines, server subtotal/CGST/SGST (`computeSessionBalanceSummary`), and `"Order More Items"`.           |
| **Customer self-service `Request Bill` (`POST /public/qr/:token/bill` & `:token/request-bill`)**        | **Gap (High)**        | Both `BillingService.generateOrGetCustomerBill` (`billing.service.ts:840`) and `SessionsService.lockSessionForCheckoutCustomer` (`sessions.service.ts:582`) fail in live Postgres due to `audit_logs` FK.           |
| **Staff Order Edit / Pre-Prep Cancel modal with before/after review**                                   | **Partial Gap (Med)** | `OrderEditCancelModal` (`order-edit-cancel-modal.tsx:1-379`), `order-edit.ts:1-148`, wired into `WaiterOrderingWorkspace` & `LiveFloorPage`. Single-item partial cancel lacks strikethrough on KDS/print.           |
| **Concurrent first-order race protection (`uq_active_session_per_table`)**                              | **Partial Gap (Med)** | DB partial unique index prevents duplicate active sessions; `openTableSession` catches `P2002`, but `placeCustomerOrder`/`placeStaffOrder` rethrow `409` on differing idempotency keys; no live Postgres race test. |
| **KDS / Floor / Running Bill consistency & realtime/polling recovery**                                  | **Verified**          | Floor subscribes to `/kds` (`floor.event` + `kds.event`) with `5s` polling fallback and `20s` reconciliation; customer QR polls `/session` every `3s`/`4.5s`/`10s`.                                                 |

---

## 3. Evidence & Source References

### Backend & Schema Verified

- **Database Schema & Migrations:**
  - `prisma/schema.prisma`: `AuditLog` (`lines 599-618`), `DiningSession` (`925-963`), `SessionGuest` (`965-985`), `Order` (`987-1045`), `OrderItem` (`1047-1062`).
  - `prisma/migrations/20261111000000_phase1_foundation/migration.sql`: `audit_logs.actor_user_id UUID NOT NULL` (`line 95`), `audit_logs_actor_user_id_fkey` (`line 131`), `FORCE ROW LEVEL SECURITY` (`lines 186-191`).
  - `prisma/migrations/20261111000200_phase3_ordering_and_sessions/migration.sql`: `order_items CHECK ("quantity" > 0)` (`line 91`), `uq_active_session_per_table` (`line 138`), RLS on `dining_sessions`, `session_guests`, `orders`, `order_items`, `outbox_events` (`lines 215-219`).
- **Controllers, Services & DTOs:**
  - `apps/api/src/modules/sessions/sessions.controller.ts` (`lines 1-100`): `@Roles(...)`, `@RequirePermissions(...)`, `@AllowDuringLockOrSettlement()`, `ParseUUIDPipe`.
  - `apps/api/src/modules/sessions/public-sessions.controller.ts` (`lines 1-19`): `@Public()`, `@Throttle({ default: { limit: 15, ttl: 60_000 } })`.
  - `apps/api/src/modules/sessions/dto/session-lifecycle.dto.ts` (`lines 1-53`): `ModifyOrderItemsDto` (`ArrayMinSize(1)`, `ArrayMaxSize(40)`, `quantity` `0..50`), `SettleSessionDto`, `CloseSessionDto`.
  - `apps/api/src/modules/sessions/sessions.service.ts` (`lines 1-972`): `runInTenantTx` + `requireOutletContext(principal)` throughout; `modifyOrderItems` (`lines 303-519`) preserves original `quantity > 0` on cancelled lines (`line 417`), emits `OrderEvent`, `AuditLog` (`ctx.userId`), `kot.updated`, and `session.updated` outbox events.
  - `apps/api/src/modules/ordering/ordering.controller.ts` (`lines 55-138`) & `public-ordering.controller.ts` (`lines 1-35`).
  - `apps/api/src/modules/ordering/ordering.service.ts` (`lines 144-1484`): server-computed prices/totals, `Idempotency-Key` check (`lines 169-181`), `ADD-ON` round tagging (`lines 342-349`), `listFloorSessions` (`lines 499-657`).
  - `apps/api/src/modules/kitchen/kitchen.controller.ts`, `kitchen.service.ts`, `kitchen.gateway.ts`, `outbox-relay.service.ts`: `OutboxRelayService` dispatches `order.created`, `kot.acknowledged`, `kot.updated` (`kds.event`) and `session.updated`, `session.closed` (`floor.event`) to authenticated JWT-derived rooms (`kdsStaffRoom`, `kdsKitchenRoom`).
  - `packages/shared/src/session.ts` (`lines 11-63`): `mapSessionStatusToStage`, `computeSessionBalanceSummary` (excludes `CANCELLED` orders and `status === 'CANCELLED'` items).

### Frontend Verified

- **Live Floor Dashboard:** `apps/web/src/app/dashboard/floor/page.tsx` (`lines 1-979`), `apps/web/src/features/floor/hooks/use-floor-data.ts` (`lines 1-43`), `apps/web/src/features/floor/lib/floor-sync.ts` (`lines 1-140`), `apps/web/src/lib/api-client.ts` (`lines 1320-1373`). No mock fixtures (`Rahul S.`, `Pooja V.`, `tbl_t1`) remain in Floor source.
- **Staff Order Edit / Pre-Prep Cancel:** `apps/web/src/components/order-edit-cancel-modal.tsx` (`lines 1-379`), `apps/web/src/features/sessions/lib/order-edit.ts` (`lines 1-148`), integrated in `apps/web/src/components/waiter-ordering-workspace.tsx` (`lines 678-709, 1085-1103`) and `apps/web/src/app/dashboard/floor/page.tsx` (`lines 897-927, 959-976`).
- **Customer QR & Running Bill:** `apps/web/src/app/t/[token]/page.tsx` (`lines 1-2147`).

---

## 4. Known Finding Re-evaluation & Findings Classification

### Finding 1 — [HIGH] `AuditLog.actorUserId` FK & `NOT NULL` Violation Across Customer & Webhook Audit Writes

- **Prompt Reference:** Re-evaluate Step 3 finding on `BillingService.generateCustomerBill` and `actorUserId: guest.id`.
- **Verification & Correction of Details:**
  1. **Exact Symbol:** In `apps/api/src/modules/billing/billing.service.ts:806`, the method is named **`generateOrGetCustomerBill`** (not `generateCustomerBill`). Line `840` passes `actorUserId: guest.id, actorRole: 'GUEST'` to `consolidateBillTx`, which writes `tx.auditLog.create` at line `717`.
  2. **Wider Scope Discovered:** The **exact same defect exists inside Phase 5** at `apps/api/src/modules/sessions/sessions.service.ts:582` (`SessionsService.lockSessionForCheckoutCustomer`, backing `POST /api/v1/public/qr/:token/request-bill`), which passes `actorUserId: guest.id, actorRole: 'GUEST'` to `performCheckoutLockTx` (`line 160`). It also exists in `PaymentsService` (`apps/api/src/modules/payments/payments.service.ts:887, 962, 989` passing `ctx.guestId`, and `1155, 1171` passing `attempt.tenantId` for `'WEBHOOK'`).
  3. **Why Passing `actorUserId: null` Alone Is Insufficient:** `prisma/schema.prisma:602,613` defines `actorUserId String @map("actor_user_id") @db.Uuid` as **non-nullable** with FK `@relation(fields: [actorUserId], references: [id], onDelete: Restrict)` (`migration.sql:95,131`). Fixing this requires a **Prisma schema & SQL migration** making `actor_user_id` nullable (and optionally adding nullable `actor_guest_id` / `actor_type` fields) plus updating `BillingService`, `SessionsService`, and `PaymentsService`.
  4. **Why Unit Tests Missed It:** `sessions.service.spec.ts`, `billing.service.spec.ts`, and `payments.service.spec.ts` mock `tx.auditLog.create` in memory and do not enforce PostgreSQL foreign-key constraints.
- **Severity & Classification:** **HIGH**; **Non-blocking for Phase 5 core completion verdict** because staff-initiated `Request Bill` (`POST /sessions/:id/request-bill`), `Open`/`Reopen`/`Settle`/`Close`, Floor alerts, Order Edit/Cancel, and Customer Running Bill (`Order More`, rounds, totals) function cleanly, and customer checkout (`Request Bill → Payment → Receipt`) maps to Phase 6 (`plan.md:142`). **However, it is a Mandatory Day-1 Blocker for Phase 6.**

### Finding 2 — [MEDIUM] Partial Single-Item Cancellation Not Filtered/Struck-Through on KDS & KOT Print

- **Source:** `apps/api/src/modules/sessions/sessions.service.ts:413-421`, `apps/web/src/app/dashboard/kds/page.tsx:739-755`, `apps/web/src/components/kot-print-modal.tsx:103-112`, `apps/web/src/app/t/[token]/page.tsx:1636-1656`.
- **Analysis:** To avoid violating `order_items CHECK ("quantity" > 0)`, `SessionsService.modifyOrderItems` keeps the pre-cancel `quantity` (`> 0`) while setting `OrderItem.status = 'CANCELLED'` and `lineTotalPaise = 0`. Whole-KOT cancellation sets `Order.kitchenStatus = CANCELLED` and removes the ticket from KDS cleanly. However, if staff cancel **1 item of a multi-item KOT** (`partial item cancellation`), the order remains active (`NEW`/`ACKNOWLEDGED`/`PREPARING`) while `/dashboard/kds` and `KotPrintModal` render `ticket.items` without checking `item.status === 'CANCELLED'`—causing KDS and thermal slips to still show the cancelled dish with its original quantity.
- **Classification:** **MEDIUM** (Non-blocking operational UI bug; recommended fix alongside Phase 6 or pre-pilot polish).

### Finding 3 — [MEDIUM] Concurrent First-Order Different-Key `P2002` Handling & Unverified Postgres Race Test

- **Source:** `apps/api/src/modules/ordering/ordering.service.ts:956, 1010-1022, 1322, 1416-1428`.
- **Analysis:** `uq_active_session_per_table` prevents two active sessions in PostgreSQL at the DB layer (`plan.md:129,133`). In `openTableSession`, `P2002` catches the race and returns the winning session. In `placeCustomerOrder` (frictionless auto-open) and `placeStaffOrder`, `catch (err)` on `P2002` only checks `tx.order.findFirst({ where: { idempotencyKey } })`; if two different guests/staff with different `Idempotency-Key`s submit Round 1 on an `AVAILABLE` table simultaneously, Transaction 2 fails with `409 Conflict` instead of joining the winning session (`openTableSession` pattern). Furthermore, no live PostgreSQL concurrency test (`Promise.all` against Postgres) has verified `plan.md`'s concurrent first-order scenario.
- **Classification:** **MEDIUM** (DB invariant holds, UX/retry polish + live Postgres concurrency test needed).

### Finding 4 — [LOW] Unwired Legacy Tests, Client Polling, Floor UI Scope & UX Minor Items

- **Legacy Playwright Spec (`apps/web/e2e/pos-lifecycle-flow.spec.ts:55-99`):** Still asserts pre-Phase-4/5 mock fixtures (`T-01`, `KOT #101`, `BILL-0042`), while Phase 5 unit/E2E scripts reside in conversation scratch rather than `apps/web` scripts/CI.
- **`Floor` -> `Billing` Destination (`floor/page.tsx:887` -> `billing/page.tsx:89`):** `Settle` routes to `/dashboard/billing?tableId=...&sessionId=...`, which remains on Phase 6 mock data (`BILL-0042`) prior to Phase 6 frontend integration.
- **Table Card `Edit KOT` Selection (`floor/page.tsx:900-906`):** Exposes `Edit KOT #<n>` for the latest editable order on a card; earlier active rounds are edited via `Waiter Station` (`/dashboard/waiter?tableId=<id>`).
- **Cancel Entire KOT on `PREPARING` (`order-edit-cancel-modal.tsx:61-71`):** Clicking `Cancel Entire KOT` on a `PREPARING` order without first typing a >= 3 char override reason sets all quantities to `0` silently on step 1 without displaying an inline validation error until clicking `Review Changes ->`.
- **Customer Live Sync Mechanism (`/t/[token]/page.tsx:305-322`):** Uses adaptive HTTP polling (`3s`/`4.5s`/`10s`) rather than WebSocket/SSE (`architecture.md:116`), which works cleanly for customer running-bill recovery and 4G tolerance.
- **Shared Cart vs Shared Running Bill (`plan.md:128`):** Multiple guests scanning the same QR keep independent pre-submit carts in browser `localStorage` and share one live backend session + combined Running Bill once orders are placed.

---

## 5. Security, Permissions & Tenant Isolation Review

- **Staff Sessions RBAC & Permissions (`sessions.controller.ts`):** All 7 routes enforce `@Roles(...)` + `@RequirePermissions(...)` (`ORDER_READ`, `ORDER_CREATE`, `BILLING_MANAGE`) + `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` (`main.ts:46-52`) + `ParseUUIDPipe`. Verified `KITCHEN` is blocked from all session endpoints, `WAITER` is blocked from `POST /sessions/:id/settle` and `PREPARING` overrides, and `TenantStatusGuard` blocks `PATCH :id/orders/:orderId/items` and `POST :id/reopen` on `LOCKED` tenants while permitting read/request-bill/settle/close settlement drain.
- **Outlet & Tenant Isolation:** Every `SessionsService` and `OrderingService` staff method calls `requireOutletContext(principal)` (no fallback to `dto.outletId`) and executes inside `this.prisma.runInTenantTx(..., ctx.tenantId)`. Floor/KDS Socket.IO `/kds` rooms are derived strictly from signed JWT claims (`kitchen.gateway.ts:133-135`), and frontend `onOutletChanged` resets tables/tickets/cursors (`floor/page.tsx:180-189,423`).
- **RLS Enforcement:** `rls-integration.rls-spec.ts` live PostgreSQL tests verify `autonex_app` (`NOSUPERUSER`, `NOBYPASSRLS`) enforces strict read/write isolation across `dining_sessions`, `session_guests`, `orders`, `order_items`, and `table_qr_tokens`.
- **Next-Party Privacy & Checksum/Snapshot Integrity:** `closeAndResetSession` (`sessions.service.ts:840-867`) revokes all `session_guests`, clears `joinCode`, sets `CLOSED`, and resets `RestaurantTable.status = AVAILABLE`. Totals, taxes, and item snapshots (`OrderItem`) remain server-computed (`int` paise).

---

## 6. Test Verification Matrix

Every check below (excluding "Tests Not Performed") was **executed directly during this read-only audit on 2026-12-10** against the unmodified workspace (`apps/api`, `apps/web`, live PostgreSQL, live API `:4000`, live Web `:3000`):

| Category                | Command / Artifact                                                                                                                                | Verified Outcome (2026-12-10)              | Details / Substantiation Status                                                                                                                                                                                                                                                             |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Automated (Passed)**  | `pnpm --filter @autonex/api test`                                                                                                                 | **PASS** (`38/38` suites, `300/300` tests) | Covers `phase5-sessions-security.spec.ts`, `sessions.service.spec.ts`, `ordering.service.spec.ts`, `table-operations.spec.ts`, `outbox-and-gateway.spec.ts`, etc. (in-memory mocks).                                                                                                        |
| **Automated (Passed)**  | `pnpm --filter @autonex/api test:rls`                                                                                                             | **PASS** (`1/1` suite, `9/9` tests)        | Live PostgreSQL under `autonex_app`; verifies cross-tenant RLS isolation on `dining_sessions`, `session_guests`, `orders`, `order_items`, `resolve_qr_token_hash`.                                                                                                                          |
| **Automated (Passed)**  | `pnpm typecheck` & `pnpm lint`                                                                                                                    | **PASS** (`16/16` tasks each, `0` errors)  | `apps/api:lint` has `311` and `apps/web:lint` has `44` pre-existing `@typescript-eslint/no-explicit-any` warnings (`0` errors).                                                                                                                                                             |
| **Automated (Passed)**  | `pnpm exec prettier --check apps packages docs`                                                                                                   | **PASS** (`exit 0`)                        | Note: root `pnpm format:check` without path filters also scans third-party `.agents/skills/**` if present.                                                                                                                                                                                  |
| **Automated (Passed)**  | Scratch unit scripts (`verify-floor-sync-unit.mjs`, `verify-order-edit-unit.mjs`, `verify-kds-sync-unit.mjs`)                                     | **PASS** (3 scripts exit `0`)              | Directly exercises pure helper logic in `floor-sync.ts`, `order-edit.ts`, and `kds-sync.ts`. Stored in conversation scratch, not repo `apps/web`.                                                                                                                                           |
| **Live E2E (Passed)**   | Scratch `verify-phase5-step2-live-floor.mjs`                                                                                                      | **PASS**                                   | Live Postgres + `:4000` + `:3000` Edge `768x1024`: Waiter PIN login, live `T1`/`T2`, zero mock/Tenant B leakage, `Seat Table`, QR order sync, Kitchen `READY` -> `READY TO SERVE` banner -> `Mark Served`, `Request Bill` -> `Reopen`, offline banner, Cashier role separation.             |
| **Live E2E (Passed)**   | Scratch `verify-phase5-step3-order-edit-running-bill.mjs`                                                                                         | **PASS**                                   | Live Postgres + `:4000` + `:3000`: Multi-guest Round 1 + Round 2 `(Add-On)`, Waiter pre-prep edit (`2 -> 1`), Floor whole-KOT cancel + KDS removal, `PREPARING` Waiter lock, Owner override w/ reason, `/t/[token]` Running Bill (`₹220.00`/`₹231.00`, `(Cancelled)`) + `Order More Items`. |
| **Live E2E (Passed)**   | Regression scratch scripts (`verify-phase4-step2-kds-live.mjs`, `verify-phase3-step3-waiter-ordering.mjs`, `verify-phase3-step2-customer-qr.mjs`) | **PASS**                                   | Confirms no regressions on KDS WebSocket/print/permissions, Waiter Station R1/R2 ordering, or Customer QR Table PIN / Waiter Approval / snapshot immutability.                                                                                                                              |
| **Tests Not Performed** | Customer `"Request Bill"` live E2E / `POST /public/qr/:token/request-bill` live DB test                                                           | **Not Executed (Known Fail)**              | Excluded from `verify-phase5-step3-order-edit-running-bill.mjs` because both fail with `P2003` FK error in Postgres (`AuditLog.actorUserId`).                                                                                                                                               |
| **Tests Not Performed** | Live Postgres concurrent Round-1 race test (`uq_active_session_per_table`)                                                                        | **Not Executed**                           | Only mocked single-key `P2002` recovery is tested (`ordering.service.spec.ts:736`); parallel real-DB frictionless race with distinct keys untested.                                                                                                                                         |
| **Tests Not Performed** | Multi-outlet intra-tenant Floor/Waiter UI switch E2E                                                                                              | **Not Executed**                           | Cross-tenant isolation verified live; `DashboardShell` `onOutletChanged` outlet-switch reset verified by code inspection (`floor/page.tsx:180,423`).                                                                                                                                        |
| **Tests Not Performed** | Partial single-item cancel KDS & Thermal KOT print E2E                                                                                            | **Not Executed**                           | Step 3 E2E only reduced item qty (`2->1`) or cancelled whole KOT; single-item removal inside multi-item KOT exposes Finding 2 on KDS/`KotPrintModal`.                                                                                                                                       |
| **Not Substantiated**   | Legacy `apps/web/e2e/pos-lifecycle-flow.spec.ts`                                                                                                  | **Legacy / Stale**                         | `apps/web/package.json` `"test"` only runs `tsc --noEmit`; legacy `e2e/` expects pre-Phase-4/5 mock strings (`T-01`, `KOT #101`, `BILL-0042`).                                                                                                                                              |

---

## 7. Roadmap & Architecture Alignment

- **`PRD.md` Alignment:** Covers Flows A, B, and Phase 5 portions of Flow C (`Staff Assisted Ordering` edits/pre-prep cancel, `ADD-ON` tags, live `Running Bill`, Waiter `Ready` pickup alerts, optional 4-digit Table PIN & Waiter Approval prank-order guards). Only customer-initiated `"Request Bill"` in Flow C is deferred to Phase 6 settlement remediation.
- **`plan.md` Alignment:** Follows Phase 5 modular monolith scope cleanly without prematurely implementing Phase 6 `/dashboard/billing` settlement UI (`BILL-0042` remains untouched on `/dashboard/billing`).
- **`architecture.md` Deviations (Documented):**
  1. `Customer QR` (`/t/[token]`) polls HTTP `GET /public/qr/:token/session` (`3s`/`4.5s`/`10s`) rather than maintaining a WebSocket/SSE stream.
  2. Shared dining experience provides a shared session and shared consolidated running bill after placement rather than real-time shared pre-submit cart state across multiple diner phones.
  3. `AuditLog` strict `actor_user_id -> users(id)` FK did not account for non-user actors (`GUEST`, `WEBHOOK`), creating Finding 1.

---

## 8. Formal Verdict & Required Follow-Up Actions

### Formal Verdict: **COMPLETE WITH NON-BLOCKING GAPS**

Phase 5 deliverables are complete and verified for staff floor operations, multi-round dining sessions, order editing/pre-preparation cancellation, permission/RLS security, and customer running-bill display. However, the **High** `AuditLog` schema/FK defect (plus two Medium consistency/concurrency items) must be tracked into immediate Phase 6 remediation:

1. **Mandatory Phase 6 Step 1 Gate (High):** Migrate `audit_logs` (`actor_user_id` nullable or dedicated nullable `actor_guest_id` / `actor_type` column), and update `SessionsService.lockSessionForCheckoutCustomer`, `BillingService.generateOrGetCustomerBill`, and `PaymentsService` guest/webhook audit logs so self-service `Request Bill`, public Razorpay checkout, and webhooks succeed against live PostgreSQL.
2. **Pre-Pilot Kitchen Polish (Medium):** Update `/dashboard/kds/page.tsx:739`, `KotPrintModal` (`kot-print-modal.tsx:103`), and `/t/[token]` `placedOrderSummary` (`page.tsx:1636`) to clearly badge/strike or hide items where `item.status === 'CANCELLED'`.
3. **Concurrency Hardening (Medium):** Update `P2002` recovery in `OrderingService.placeCustomerOrder` and `placeStaffOrder` to retry/join the winning session when two callers with distinct `Idempotency-Key`s race on an `AVAILABLE` table, and add a real-Postgres concurrency integration test.
4. **Test Hygiene (Low):** Port/consolidate scratch E2E & helper specs (`floor-sync`, `order-edit`, live floor/KDS/QR flows) into `apps/web` test/e2e suites and retire legacy mock assertions in `pos-lifecycle-flow.spec.ts`.

---

## 9. Exact Next Phase Scope (`plan.md`)

Per `plan.md` (lines 138–159), the exact next roadmap phase is:

> ## Phase 6: Final Billing + Payments (Days 54–74)
>
> - **Required Screens:**
>   - Cashier Billing & Settlement Screen (itemized consolidated bill, CGST/SGST breakdown, manager discount modal, `UPI / Cash / Card` buttons).
>   - Customer Checkout & Digital Receipt Screen (Request Bill → Dynamic UPI QR / App Intent → Paid Receipt).
>   - Owner Daily Summary Dashboard (Today's Orders, Gross/Net Revenue, Cash vs. UPI vs. Card split, Top 5 dishes).
> - **Backend Functionality:**
>   - `billing` module: Consolidate session items, calculate configurable GST (e.g., 2.5% CGST + 2.5% SGST), generate sequential invoice number per tenant.
>   - `payments` module: Razorpay dynamic UPI QR / order API, `HMAC-SHA256` webhook handler (idempotent by `gateway_payment_id`), plus cashier `Mark Paid (Cash/Card/UPI Manual)` override.
>   - Atomic settlement transaction: `Payment = PAID`, `Session = CLOSED`, `Table = AVAILABLE`, `OutboxEvent` emitted.
> - **Database Requirements:**
>   - Tables: `bills`, `payments`, `tenant_invoice_counters` (atomic row lock for gap-free bill numbers).
>   - Immutable `bill_snapshot_jsonb` so menu/tax edits later never mutate historical bills.
> - **Testing Scenarios:**
>   - Duplicate Razorpay payment webhooks settle the bill once and reject/ignore replays safely.
>   - Webhook lag scenario: Cashier verifies counter UPI soundbox and completes `UPI_MANUAL`, freeing the table immediately; late webhook reconciles without double-counting.
> - **Dependencies:** Phase 5 `sessions` + Razorpay Sandbox/Live merchant test keys.
