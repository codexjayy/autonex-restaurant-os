# Phase 4 — Step 2: KDS Live Frontend Integration Report

**Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS (ORDINO)  
**Scope:** Phase 4, Step 2 — Live Kitchen Display System (KDS) frontend integration (`plan.md` & `prd.md`)

---

## 1. Scope Completed

Replaced the mock-only KDS board (`kot_101`–`kot_103`) at `/dashboard/kds` with a live, backend-integrated Kitchen Display System inside `DashboardShell`:

- **Live Backend Integration (`apps/web/src/lib/api-client.ts`, `apps/web/src/app/dashboard/kds/page.tsx`):**
  - Added `fetchKdsBoard`, `acknowledgeKdsOrder`, and `transitionKdsOrderStatus` calling `GET /api/v1/kds/orders`, `POST /api/v1/kds/orders/:orderId/acknowledge`, and `PATCH /api/v1/kds/orders/:orderId/status`.
  - Wrapped `/dashboard/kds` in `DashboardShell` with `onOutletChanged` reset so switching outlets clears tickets, cursor, and seen-event sets immediately and isolates tenant/outlet data.
  - Added loading skeletons, empty state (`kds-empty-state`), error banner (`kds-error-banner`), and manual retry (`kds-retry-btn`).
- **Socket.IO `/kds` + 4s `?since=` Polling Fallback (`apps/web/src/features/kds/lib/kds-sync.ts`):**
  - Connected `socket.io-client` to `${WS_BASE_URL}/kds` using authenticated staff JWTs.
  - Implemented `claimKdsEventId` (bounded 500-entry `Set`) to deduplicate `kds.event` deliveries and `mergeKdsTickets` to merge full snapshots, `?since=` deltas, and WS updates in chronological order (`createdAt ASC`) while moving `SERVED` tickets to the Recently Served drawer.
  - On `kds:connected` (including reconnects), triggers `?since=` cursor catch-up. When Socket.IO is not `CONNECTED` or `navigator.onLine === false`, displays `kds-offline-banner` and polls `GET /api/v1/kds/orders?since=<cursor>` every `4s`.
- **KDS Ticket UI, Actions, Audio & Thermal Print:**
  - Displays `KOT #`, `Round` / `ADD-ON · R<n>` badge, `Table #`, order source (`QR Order` / `Waiter / POS`), item quantities, dietary pills (`VEG` / `NV` / `EGG`), `modifiersSnapshotJson`, per-item `prepNotes`, order `notes`, live elapsed minute timer with aging colors (`<10m`, `10–19m`, `>=20m`), and status filters (`All Open`, `New / Pending`, `Preparing`, `Ready`) + station filter.
  - Role-aware action buttons (`getPermittedKdsActions`) mirror backend permissions: `OWNER`/`MANAGER`/`KITCHEN` can `Acknowledge`, `Start Preparing`, `Mark Ready`, and `Mark Served`; `WAITER` can only `Mark Served` on `READY` tickets; `CASHIER` sees a read-only board. Per-ticket `pendingOrderIds` prevents duplicate concurrent requests.
  - Notification chime (`useKdsAudio`) triggers via `shouldChimeForTicket` only on genuinely new `order.created` (`NEW`) tickets, never on initial load, reconnect replay, or status updates.
  - Integrated existing `KotPrintModal` (`58mm` / `80mm` `@media print` CSS) on every active and recently-served ticket.

---

## 2. Files Changed

- **Created:**
  - `apps/web/src/features/kds/lib/kds-sync.ts` — Ticket merge, `eventId` deduplication, chime deduplication, role-permitted KDS actions, and elapsed-time calculation.
  - `docs/audit/PHASE_4_STEP_2_KDS_LIVE_UI_REPORT.md` — This audit report.
- **Modified:**
  - `apps/web/src/lib/api-client.ts` — Added `fetchKdsBoard`, `acknowledgeKdsOrder`, `transitionKdsOrderStatus`.
  - `apps/web/src/app/dashboard/kds/page.tsx` — Replaced all mock tickets with live KDS APIs, Socket.IO `/kds`, `4s` `?since=` polling fallback, offline banner, role-aware actions, chime deduplication, and `KotPrintModal`.

---

## 3. Security Considerations

- Frontend `getPermittedKdsActions` only guides UI controls; `KitchenController` (`@Roles`, `@RequirePermissions`) and `KitchenService` remain the authoritative enforcement boundary.
- Socket.IO `/kds` room membership is derived strictly from the signed JWT on the server (`KitchenGateway`), and the client additionally filters incoming `kds.event` envelopes by `activeOutletIdRef`.
- Action feedback and ticket state updates occur only after confirmed `200`/`201` API responses (never optimistic false success), and conflicts trigger a full board re-sync.

---

## 4. Verification & Test Results

- **Web KDS Sync Unit Tests (`verify-kds-sync-unit.mjs`):** **PASS** (`mergeKdsTickets`, `claimKdsEventId`, `shouldChimeForTicket`, `getPermittedKdsActions`, `computeElapsedMinutes`).
- **Live Headless Edge E2E (`verify-phase4-step2-kds-live.mjs` vs `http://localhost:3000` + `http://127.0.0.1:4000`):** **PASS**
  - Kitchen PIN login on `768x1024` tablet viewport: `Live WebSocket` connected, empty state shown, zero mock `KOT #101`, zero Tenant B `Bistro Secret Pasta` leakage.
  - Real-time Round 1 QR order (`Paneer Tikka`, `Full`, `Jain / less spicy`) & Round 2 (`ADD-ON · R2`) streamed to `/dashboard/kds` via Socket.IO without reload.
  - Kitchen progressed `KOT #1` through `NEW → ACKNOWLEDGED → PREPARING → READY`, opened `KotPrintModal` (`58mm`/`80mm`), and verified `kds-offline-banner` on network drop.
  - Waiter saw `Mark Served` only on `READY` `KOT #1` (not on `NEW` `KOT #2`) and transitioned `KOT #1 → SERVED`.
  - Cashier saw a read-only KDS board (`0` action buttons).
- **Regression E2E (`verify-phase3-step3-waiter-ordering.mjs`):** **PASS**.
- **Monorepo `pnpm typecheck`, `pnpm lint` (`0` errors), `pnpm format:check`:** **PASS**.
- **API Jest & RLS Suites (`pnpm --filter @autonex/api test`, `test:rls`):** **PASS** (`37/37` suites, `292/292` tests; `1/1` RLS suite, `9/9` tests).

---

## 5. Unresolved Issues

- None for Phase 4 Step 2.
