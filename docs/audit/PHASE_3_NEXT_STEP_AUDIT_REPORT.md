# Phase 3 — Next Step Roadmap Audit Report

**Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS (ORDINO)  
**Audit Basis:** `plan.md`, `prd.md`, `architecture.md`, Phase 3 Step 1–3 implementation reports, and direct inspection of backend/frontend source files.

---

## 1. Roadmap Position & Phase 3 Verification

Following completion of **Phase 3 — Step 3 (Waiter Assisted Ordering UI Consolidation)**, all deliverables of **Phase 3: Customer Mobile Ordering (Days 22–42)** in `plan.md` are **COMPLETE**:

| Phase 3 Deliverable (`plan.md`)                                                                                               | Status       | Evidence / Actual Code & Reports                                                                                                                                                 |
| :---------------------------------------------------------------------------------------------------------------------------- | :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public QR landing endpoint validating signed QR token and issuing short-lived `table_session_token` / `guestToken`            | **Complete** | `PublicOrderingController` (`GET /api/v1/public/qr/:token`, `POST /join`, `GET /session`, `POST /orders`), `PHASE_3_STEP_1_ORDERING_SECURITY_REPORT.md`                          |
| `ordering` module: server-side price lookup, stock check, `Idempotency-Key` deduplication (`24h`), price snapshot persistence | **Complete** | `OrderingService`, `OrderingController` (`@RequirePermissions`, `runInTenantTx`, `pos-ordering.dto.ts`), `rls-integration.rls-spec.ts`                                           |
| Rate limiting via `ThrottlerGuard` on public QR order routes                                                                  | **Complete** | `PublicOrderingController` per-route `@Throttle(...)`                                                                                                                            |
| No-App Customer QR Web Menu (`/t/[token]`) with Veg/Non-Veg filter, search, dish modifiers, cooking notes                     | **Complete** | `apps/web/src/app/t/[token]/page.tsx`, `MenuItemCustomizerModal`, `PHASE_3_STEP_2_CUSTOMER_QR_UI_REPORT.md`                                                                      |
| Cart Drawer + Explicit Order Review/Confirmation step + Order Placed status page                                              | **Complete** | `apps/web/src/app/t/[token]/page.tsx` (`CART` → `REVIEW` → `qr-order-placed-card`)                                                                                               |
| Basic Staff Assisted Ordering screen (Waiter selects table and punches verbal orders)                                         | **Complete** | `apps/web/src/components/waiter-ordering-workspace.tsx`, `/dashboard/waiter`, `/dashboard/staff-order`, `DashboardShell`, `PHASE_3_STEP_3_WAITER_ASSISTED_ORDERING_UI_REPORT.md` |

---

## 2. Exact Next Incomplete Roadmap Step

According to `plan.md` (lines 92–112), the exact next incomplete roadmap step is:

> **Phase 4: KDS with Real-Time Orders (Days 32–52)**

No Phase 3 items remain pending, and no roadmap steps were renamed, merged, or reordered.

---

## 3. Actual Implementation Audit for Phase 4

Direct inspection of `apps/api/src/modules/kitchen/`, `apps/web/src/app/dashboard/kds/page.tsx`, `apps/web/src/features/kds/`, and `apps/web/src/components/kot-print-modal.tsx` shows that **backend scaffolding exists, while KDS frontend integration and controller/waste security hardening remain incomplete**:

### A. Backend (`apps/api/src/modules/kitchen/`)

- **Complete / Implemented:**
  - `OutboxRelayService` (`outbox-relay.service.ts`): polls `outbox_events` every `250ms` via `SELECT ... FOR UPDATE SKIP LOCKED` (`DEFAULT_BATCH_SIZE = 50`), reclaims stale `PROCESSING` rows after `30_000ms`, and dispatches committed events to `KitchenGateway` and `RealtimeEventsService`.
  - `KitchenGateway` (`kitchen.gateway.ts`): Socket.IO `/kds` namespace authenticating staff JWTs, rejecting `PENDING_APPROVAL` / `REJECTED` / `SUSPENDED` tenants, and joining verified rooms (`kdsStaffRoom`, `kdsKitchenRoom`).
  - `KitchenService` (`kitchen.service.ts`): `getKdsBoard` (with `since` cursor-based incremental polling, `station` filter, `includeServed`), `getKdsTicket`, `acknowledgeOrder` (idempotent), and `transitionOrderStatus` (`NEW → ACKNOWLEDGED → PREPARING → READY → SERVED / CANCELLED`) wrapped in `this.prisma.runInTenantTx(..., ctx.tenantId)`.
  - Unit tests exist: `apps/api/test/kitchen.service.spec.ts` and `apps/api/test/outbox-and-gateway.spec.ts`.
- **Partial / Security Gaps Found:**
  - `KitchenController` (`kitchen.controller.ts`) applies `@Roles(...)` and `@AllowDuringLockOrSettlement()`, **but lacks `@RequirePermissions(...)`** on all 6 endpoints (`ORDER_READ`, `KITCHEN_UPDATE`, `WASTE_MANAGE`).
  - `POST /kds/waste` (`KitchenController.logWaste`) accepts `@Body() dto: any` and resolves `outletId: principal.outletId ?? dto.outletId` (client `outletId` fallback bypass).
  - `FoodWasteService` (`food-waste.service.ts`) executes `this.prisma.foodWasteLog.create(...)` and `this.prisma.auditLog.create(...)` directly outside `this.prisma.runInTenantTx(...)` and writes `actorUserId: staffMembershipId` instead of `userId`.

### B. Frontend (`apps/web/src/app/dashboard/kds/page.tsx` & `apps/web/src/features/kds/`)

- **Pending / Mock-Only:**
  - `apps/web/src/app/dashboard/kds/page.tsx` is **100% hardcoded mock data** (`kot_101` Paneer Butter Masala, `kot_102` Chicken Biryani, `kot_103` Dal Makhani) with local React state only.
  - **Zero backend API integration**: does not call `GET /api/v1/kds/orders`, `POST /api/v1/kds/orders/:orderId/acknowledge`, or `PATCH /api/v1/kds/orders/:orderId/status`.
  - **Zero real-time transport**: does not connect to Socket.IO `/kds` (`KitchenGateway`), has no `4s` cursor polling (`?since=`) fallback on disconnect, and has no offline/reconnecting warning banner.
  - **Thermal KOT Print View**: `apps/web/src/components/kot-print-modal.tsx` already implements `58mm` / `80mm` `@media print` CSS (`#autonex-kot-print-sheet`), but is **not wired** into `/dashboard/kds`.
  - **KDS UI Components**: `apps/web/src/features/kds/` (`KdsHeader`, `KdsTicketCard`, `useKdsAudio`) exist, and `DashboardShell` exposes `Kitchen KDS` (`/dashboard/kds`) to `OWNER`, `MANAGER`, `CASHIER`, `WAITER`, `KITCHEN`.

---

## 4. Exact Scope of Phase 4

Per `plan.md` (Days 32–52) and `prd.md`:

1. **Security & Backend Hardening (`kitchen` module):**
   - Enforce `@RequirePermissions(...)` on `KitchenController` (`Permissions.ORDER_READ` for `GET`, `Permissions.KITCHEN_UPDATE` for `acknowledge`/`status`, `Permissions.WASTE_MANAGE` for `waste`).
   - Replace `@Body() dto: any` and `principal.outletId ?? dto.outletId` on `POST /kds/waste` with a validated DTO + `requireOutletContext(principal)`, and wrap `FoodWasteService` in `runInTenantTx` with `ctx.userId` for `AuditLog.actorUserId`.
   - Verify atomic `Order + KOT + OutboxEvent` commits, `OutboxRelayService` `SKIP LOCKED` dispatch, and `KitchenGateway` WS room isolation + `GET /kds/orders?since=` cursor sync under live PostgreSQL RLS.
2. **Live Kitchen Display System (`/dashboard/kds`):**
   - Replace all hardcoded mock tickets (`kot_101`–`kot_103`) with live `GET /api/v1/kds/orders` hydration and `onOutletChanged` outlet switching inside `DashboardShell` (or fullscreen KDS mode).
   - Connect to Socket.IO `/kds` (`kds.event`) with `event_id` deduplication, audio chime on new `ORDER_PLACED` / `ADD-ON` tickets, elapsed timer + color alerts, prep notes, station filter, and 2-tap `Acknowledge` / `Preparing` / `Ready` / `Served` actions backed by `POST /kds/orders/:id/acknowledge` and `PATCH /kds/orders/:id/status`.
   - Implement **offline/reconnect resilience**: display a loud offline/reconnecting warning banner when WS disconnects (`> 5s`) and automatically fall back to `4s` cursor polling (`GET /api/v1/kds/orders?since=<cursor>`), catching up missed KOTs cleanly on reconnect.
   - Wire `KotPrintModal` (`58mm` / `80mm` thermal print CSS) onto KDS tickets.

---

## 5. Existing Modules, APIs & Dependencies

- **Backend Modules:** `KitchenModule` (`KitchenController`, `KitchenService`, `KitchenGateway`, `OutboxRelayService`, `FoodWasteService`), `OrderingModule` (writes `Order` + `OutboxEvent` inside `runInTenantTx`), `AuthModule` / `TenantStatusGuard` / `PermissionsGuard`, `RealtimeEventsService`.
- **APIs & WS Events:**
  - `GET /api/v1/kds/orders?since=&includeServed=&station=`
  - `GET /api/v1/kds/orders/:orderId`
  - `POST /api/v1/kds/orders/:orderId/acknowledge`
  - `PATCH /api/v1/kds/orders/:orderId/status`
  - Socket.IO `/kds` (`kds:connected`, `kds:error`, `kds:ping`, `kds.event`)
- **Frontend Modules:** `apps/web/src/app/dashboard/kds/page.tsx`, `apps/web/src/features/kds/`, `apps/web/src/components/kot-print-modal.tsx`, `apps/web/src/lib/api-client.ts`.
- **Dependencies Satisfied:** Phase 1 (`identity`, `tenancy`, RLS), Phase 2 (`menus`, `tables`), Phase 3 (`ordering` write flow + Customer QR + Waiter Station).

---

## 6. Security & Regression Risks

- **Authorization Bypass Risk:** `KitchenController` currently lacks `@RequirePermissions(...)`, and `POST /kds/waste` accepts untyped `@Body() dto: any` with `principal.outletId ?? dto.outletId` outside `runInTenantTx`.
- **Cross-Tenant WS Leakage Risk:** `KitchenGateway` derives rooms strictly from verified JWT `tenantId` and `outletId`, which must remain invariant (never trust client-supplied room/tenant/outlet parameters). Also verify `LOCKED` tenant write behavior on KDS transitions vs `@AllowDuringLockOrSettlement()`.
- **Phantom / Duplicate KOT Risk:** Events must only emit via `OutboxRelayService` after DB commit (`SKIP LOCKED`); client must deduplicate `kds.event` by `eventId` so WS + `4s` polling catch-up never double-chimes or duplicates cards.
- **Regression Surface:** Phase 3 Customer QR (`/t/[token]`) and Waiter Station (`/dashboard/waiter`) status badges rely on `Order.kitchenStatus` transitions emitted by `KitchenService`.

---

## 7. Recommended Implementation Sequence for Phase 4

1. **Step 1 — KDS Backend Security, Outbox & RLS Verification:**
   - Add `@RequirePermissions(...)` to `KitchenController`, replace `POST /kds/waste` `any` DTO + `dto.outletId` fallback, wrap `FoodWasteService` in `runInTenantTx`, and verify `OutboxRelayService` + `KitchenGateway` + `GET /kds/orders?since=` with unit tests and live RLS/HTTP verification.
2. **Step 2 — Live KDS Frontend, Socket.IO + 4s Polling Fallback & Thermal Print:**
   - Replace hardcoded mock state in `apps/web/src/app/dashboard/kds/page.tsx` with live `/kds/orders` APIs, Socket.IO `/kds` subscription, automatic `4s` `?since=` polling fallback + offline banner, audio chime, `ADD-ON` round badges, `Acknowledge` / `Preparing` / `Ready` / `Served` actions, and `KotPrintModal` (`58mm`/`80mm`) integration.
   - Verify end-to-end with live Playwright Edge E2E (Order placed from Customer QR / Waiter Station → real-time KDS ticket → `Preparing` → `Ready` → offline WS drop → 4s polling catch-up → thermal print view) plus Phase 3 regression checks.
