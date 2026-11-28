# AutoNex Restaurant OS — Phase 2 Next Step Identification & Plan Audit Report

**Audit Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS / **ORDINO**  
**Source of Truth:** `prd.md`, `plan.md`, `architecture.md`, and completed Phase 2 reports (`PHASE_2_STEP_1_MENU_QR_AUDIT_REPORT.md` through `PHASE_2_STEP_4_TABLE_QR_UI_REPORT.md`)

---

## 1. Phase 2 Progress & Verified Completed Deliverables

Phase 2 (**Menu Management + QR Generation**) has completed Steps 1–4 and satisfies all core roadmap deliverables in `plan.md` (lines 48–66):

| Phase 2 Deliverable (`plan.md`)                                                  | Completed Step | Verification Evidence                                                                                                                                             |
| :------------------------------------------------------------------------------- | :------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Menu & Table/QR Baseline Audit & PRD Alignment                                   | Step 1         | `docs/audit/PHASE_2_STEP_1_MENU_QR_AUDIT_REPORT.md`                                                                                                               |
| Security, `TenantStatusGuard` LOCKED isolation & `@RequirePermissions`           | Step 2         | `TenantStatusGuard`, `@RequirePermissions` on `MenusController` & `TablesController`, `TableOperationsService` `runInTenantTx` + DTOs (`phase2-security.spec.ts`) |
| `menus` backend + WebP upload & Stock enforcement (`in_stock` blocking orders)   | Step 2         | `MenusService`, `MediaService` (`sharp` WebP), `DirectDelivery`/`CounterTakeaway`/`Channels` stock checks, `rls-integration.rls-spec.ts` (8/8 passed)             |
| Menu Manager UI (`/dashboard/menu`) — Category CRUD, Dish CRUD, Half/Full, Stock | Step 3         | Removed mock `INITIAL_*` arrays; `DashboardShell` integration; real WebP upload; live Edge E2E verified `409 OUT_OF_STOCK` on `/t/[token]`                        |
| `Plan.maxTables` quota (`pg_advisory_xact_lock`), Bulk QR PDF ORDINO branding    | Step 4         | `TablesService.enforceTableQuotaTx`, `QrPdfService.buildBulkTableQrPdf` ORDINO header/footer, unit + concurrent `[201, 403]` E2E verified                         |
| Table Floor Setup & Printable QR Sheet (`/dashboard/tables`)                     | Step 4         | Live `table.status` badges + realtime sync, QR Revoke & Regenerate recovery UI, RBAC (`OWNER`/`MANAGER` vs read-only `WAITER`), `ordino-*` filenames              |

_(Minor operational note carried cleanly outside MVP blockers: cloud `S3_STORAGE_DRIVER=s3` raw presign remains closed until post-upload transcoding exists, while `POST /menus/images/upload` handles compressed WebP in both local and cloud modes.)_

---

## 2. Exact Next Incomplete Deliverable (`plan.md`)

With Phase 1 and Phase 2 complete, the exact next deliverable in `plan.md` (lines 69–88) is **Phase 3: Customer Mobile Ordering (Days 22–42)**:

> ## Phase 3: Customer Mobile Ordering (Days 22–42)
>
> - **Required Screens:**
>   - No-App Customer QR Web Menu (Veg/Non-Veg filter, search, dish modifiers, cooking notes like _Jain / less spicy_).
>   - Cart Drawer + Order Confirmation screen (explicit review step to avoid accidental orders) + Order Placed status page.
>   - Basic Staff Assisted Ordering screen (Waiter selects table and punches verbal orders).
> - **Backend Functionality:**
>   - Public QR landing endpoint validating signed QR token and issuing a short-lived `table_session_token`.
>   - `ordering` module: Server-side price lookup (never trust client prices), stock check, `Idempotency-Key` deduplication (`24h` TTL), and price snapshot persistence.
>   - Rate limiting via `ThrottlerGuard` on public QR order routes.
> - **Database Requirements:**
>   - Tables: `orders`, `order_items` (with `item_name_snapshot`, `unit_price_snapshot`, `modifiers_jsonb`), `idempotency_keys` (`UNIQUE (tenant_id, key)`).
> - **Testing Scenarios:**
>   - Double-tapping **Place Order** on flaky 4G creates exactly 1 order and returns the same cached response.
>   - Changing a dish price mid-service does not alter already-placed order snapshots.
> - **Dependencies:** Phase 2 `menus` and `tables` QR tokens.
> - **Effort Estimate:** **3.5 person-weeks** (Backend 1.6 PW, Frontend 1.5 PW, QA 0.4 PW).

---

## 3. Relevant PRD Requirements (`prd.md`)

From `prd.md`:

- **Flow A: Customer Ordering (QR Scan → KOT) (§3):**
  - Customer scans table QR (no app install, no forced OTP/login) → mobile web menu opens with **Table #** auto-linked to an active session.
  - Customer filters **Veg / Non-Veg**, adds items with short prep notes (_less spicy_, _extra butter_, _Jain_), and taps **Place Order**.
  - Waiters can add verbal orders/add-ons to the same table session via **Staff Mode** (`2-tap` fast mobile/tablet UX).
  - Order saves to the running session and triggers an instant KOT; add-ons append to the same bill.
- **MVP Feature List (§4):**
  - **No-App Customer Web Menu:** Lightweight mobile web menu tied to the table session for multi-round ordering and viewing the live running bill.
  - **Staff Assisted Ordering Mode:** Fast mobile/tablet view for waiters or cashiers to place, edit, or cancel unprepped items for any table.
- **Non-Functional Requirements & Risk Mitigations (§7–§8):**
  - Menu loads in **< 2.5s** on Indian 4G; idempotent order submission prevents duplicate KOTs on double-taps; rate limits protect public routes.
  - Prank/accidental QR order mitigation (**§8**): explicit **Confirm Order** review step before kitchen dispatch, plus optional 4-digit table PIN / waiter-approve toggle (`OutletSettings.requireWaiterApproval`, `OutletSettings.tablePinEnabled`).

---

## 4. Existing Implementation & Audited Gaps

A baseline Phase 3 implementation already exists across `apps/api/src/modules/ordering/` and `apps/web/src/app/`, but inspecting the actual files reveals **critical UX regressions, mock screens, security bypasses, and missing RLS tests** that leave Phase 3 incomplete:

### 4.1 What Already Exists & Works

- **Backend (`OrderingService`, `PublicOrderingController`, `PublicQrController`):**
  - `GET /api/v1/public/qr/:token` resolves opaque QR tokens safely via `resolve_qr_token_hash` and returns outlet branding, live categories/items/modifiers, and `sessionPolicy`.
  - `PublicOrderingController` applies `@Throttle(...)` on `POST :token/join` (`20/60s`), `GET :token/session` (`60/60s`), and `POST :token/orders` (`120/60s`).
  - `OrderingService.executePlaceOrderTx` computes unit/line prices strictly from DB, verifies item & modifier stock (`409 OUT_OF_STOCK`), deduplicates by `@@unique([tenantId, idempotencyKey])` + request fingerprint hash (`409` on mismatch, cached replay on retry), writes `Order` + `OrderItem` immutable snapshots + `OutboxEvent` atomically inside `runInTenantTx`.
  - `OrderingService.placeCustomerOrder` natively supports **frictionless** auto-session creation and `guestToken` issuance when `require_waiter_approval === false && table_pin_enabled !== true` (lines 1261–1413).
- **Frontend Customer Menu (`apps/web/src/app/t/[token]/page.tsx`) & Staff Quick Order (`/dashboard/staff-order`):**
  - `/t/[token]/page.tsx` renders restaurant/table header, category tabs, search, Pure Veg filter, `MenuItemCustomizerModal`, `localStorage` cart persistence (`cart-storage.ts`), `Idempotency-Key` generation, and stale-price/OOS reconciliation.
  - `/dashboard/staff-order/page.tsx` integrates live `/sessions`, `/menus`, and `POST /orders/staff`.

### 4.2 Verified Gaps, Security Risks & Broken Flows

1. **Frontend Blocks Frictionless QR Ordering Despite Backend Support (`apps/web/src/app/t/[token]/page.tsx`):**
   - `OutletSettings` defaults to `requireWaiterApproval = false` and `tablePinEnabled = false`, and `OrderingService.placeCustomerOrder` (lines 1261–1413) auto-opens the session and returns `{ guestToken, guestId, sessionId }` cleanly without pre-joining.
   - However, `t/[token]/page.tsx` ignores `qrData.sessionPolicy`:
     - Lines 817–822 show _"Ask your waiter to open Table X to order"_ when `!hasActiveSession` even when `requireWaiterApproval === false && tablePinEnabled === false`.
     - Lines 596–600 (`handlePlaceOrder`) and lines 1331–1332 unconditionally intercept `!guestAuth`, change the CTA to _"Join Table to Order"_, and open `joinModalOpen` (prompting for a 4-digit join code or waiter approval).
     - Lines 662–667 fail to persist `body.guestToken` / `body.guestId` / `body.sessionId` returned by `placeCustomerOrder`, so even after an auto-opened order, `fetchSessionState(guestAuth)` passes `null`.
2. **Missing Explicit Order Confirmation Step & Dedicated Order Placed View (`apps/web/src/app/t/[token]/page.tsx` vs `plan.md:73`, `prd.md:109`):**
   - Clicking **Place Order** inside the Cart Drawer immediately dispatches `POST /public/qr/:token/orders` with zero intermediate confirmation step to review table number, line quantities, prep notes, and total before firing a kitchen KOT.
   - After ordering, it only closes the cart modal and opens the generic orders modal + flash banner rather than a clear **Order Placed** confirmation summary (`KOT #`, `Round #`, items ordered, and quick CTAs for _Track Kitchen Status_ / _Add More Items_).
3. **Mock "Waiter Station" Co-Existing Alongside Real "Quick Order" (`apps/web/src/app/dashboard/waiter/page.tsx` vs `dashboard-shell.tsx`):**
   - `DashboardShell` navigation exposes both **Waiter Station** (`/dashboard/waiter`) and **Quick Order** (`/dashboard/staff-order`) under `Restaurant Floor` for `OWNER, MANAGER, WAITER`.
   - `/dashboard/waiter/page.tsx` still renders hardcoded `DEFAULT_CATEGORIES`, `DEFAULT_MENU_ITEMS`, and mock `useFloorData()` (`tbl_t1`, `"Rahul S."`) instead of live outlet tables, categories, and `POST /api/v1/orders/staff`. (`apps/web/src/app/dashboard/pos/page.tsx` and `/order/page.tsx` similarly contain hardcoded `DEFAULT_MENU_ITEMS` / `SAMPLE_MENU` mocks.)
4. **`OrderingController` Security, Validation & RLS Bypasses (`apps/api/src/modules/ordering/`):**
   - **Missing `@RequirePermissions(...)`:** Zero endpoints in `OrderingController` enforce `@RequirePermissions(...)` (`Permissions.ORDER_CREATE`, `ORDER_READ`, `SESSION_MANAGE` are unused on routes).
   - **Unvalidated `@Body() dto: any` & Client `outletId` Fallback:** `createCounterOrder`, `createDeliveryOrder`, `updateDeliveryStatus`, and `holdTicket` (lines 104–153) accept `@Body() dto: any` and `principal.outletId ?? dto.outletId`, bypassing `ValidationPipe` DTO enforcement.
   - **RLS Bypass in Secondary Ordering Services:** `CounterTakeawayService`, `DirectDeliveryService`, and `HoldRecallService` query `this.prisma.*` directly instead of `this.prisma.runInTenantTx(..., tenantId)` (failing Layer 2 Postgres RLS strict enforcement when no `SET LOCAL app.current_tenant_id` is active; `HoldRecallService.holdTicket` also writes `staffMembershipId` into `AuditLog.actorUserId` FK).
5. **Missing PostgreSQL RLS Integration Coverage for Phase 3 Tables (`apps/api/test/rls-integration.rls-spec.ts`):**
   - Although `dining_sessions`, `session_guests`, `orders`, `order_items`, `order_events`, and `outbox_events` are in `prisma/rls-policies.sql:92-97`, `rls-integration.rls-spec.ts` has zero tests verifying cross-tenant isolation or `autonex_app` policy enforcement on `dining_sessions`, `session_guests`, `orders`, `order_items`, or `idempotencyKey` scoping.
6. **Idempotency Replay & Price Snapshot HTTP/E2E Verification Gap:**
   - While `ordering.service.spec.ts` tests unit logic with a mocked `PrismaService`, there is no live HTTP/E2E verification confirming double-tap `Idempotency-Key` deduplication against PostgreSQL unique constraint `(tenant_id, idempotency_key)` and verifying placed `OrderItem` snapshots survive subsequent `PATCH /menus/items/:id` price updates.
   - Additionally, if a modifier option is edited mid-service (`MenusService.updateMenuItem` recreates options with new UUIDs), existing customer carts holding stale option IDs are silently dropped by `reconcileCartWithLiveMenu` without notifying the diner cleanly; cart reconciliation should warn visibly if a previously selected modifier option disappeared.

---

## 5. Dependencies, Risks & Roadmap Clarification Check

### Dependencies

- **Satisfied:** Phase 1 Auth/Tenancy/RLS + Phase 2 Live Menu, WebP images, Table Registry, and Opaque QR Resolution (`GET /public/qr/:token`) are all complete and verified.
- **Downstream Consumers:** Phase 4 (KDS + Outbox Relay), Phase 5 (Multi-Round Session Management), and Phase 6 (Consolidated Billing) read `orders`, `order_items`, and `outbox_events` produced by Phase 3.

### Potential Risks

- **Regression to Existing Phase 5/6 Features in `/t/[token]`:** `apps/web/src/app/t/[token]/page.tsx` (1,796 lines) already includes bill request, mock Razorpay payment, and customer feedback UI. Modifying the cart, join flow, and order confirmation in `/t/[token]` must preserve existing billing/payment/feedback hooks cleanly.
- **Breaking Pre-Existing Ordering Unit Specs:** Securing `OrderingController` with DTOs and `runInTenantTx` in `CounterTakeawayService` / `DirectDeliveryService` must update/retain compatibility with `counter-takeaway-ordering.spec.ts` and `direct-delivery.spec.ts`.
- **Conflict Between Legacy `/order` Page & `prd.md` §5:** `apps/web/src/app/order/page.tsx` renders a hardcoded Direct Online Ordering storefront (`SAMPLE_MENU`) for delivery/takeaway, which `prd.md` §5 explicitly excludes from MVP.

### Does the Roadmap Explicitly Define the Next Step or Require Clarification?

`plan.md` **explicitly** identifies **Phase 3: Customer Mobile Ordering** as the next step. However, **two minor product/routing clarifications** should be confirmed before coding so implementation matches owner/operator expectations without scope creep:

1. **`/dashboard/waiter` vs `/dashboard/staff-order` Consolidation:** Confirm whether `/dashboard/waiter` ("Waiter Station" in sidebar) should be wired directly to the live `/sessions` + `/menus` + `/orders/staff` backend (or consolidated with `/dashboard/staff-order` so waiters never encounter mock `DEFAULT_MENU_ITEMS` data).
2. **Legacy `/order` & `/dashboard/pos` Mock Cleanup Scope:** Confirm whether Phase 3 should limit frontend changes to `/t/[token]` and Waiter Assisted Ordering (`/dashboard/staff-order` & `/dashboard/waiter`), leaving `/order` & `/dashboard/pos` untouched until Phase 6 Billing / post-MVP cleanup (while still securing `OrderingController` backend DTOs & RLS).

---

## 6. Recommended Implementation Scope for Next Step (Phase 3)

A structured 3-step Phase 3 execution mirrors the proven Phase 2 cadence:

1. **Phase 3 — Step 1: Audit Verification & Backend Hardening (`ordering` module):**
   - Add `@RequirePermissions(Permissions.ORDER_CREATE / ORDER_READ / SESSION_MANAGE)` across `OrderingController`.
   - Replace `@Body() dto: any` on counter/delivery/hold routes with `class-validator` DTOs, remove client `dto.outletId` fallback, refactor `CounterTakeawayService`, `DirectDeliveryService`, and `HoldRecallService` to use `this.prisma.runInTenantTx(..., tenantId)` and valid `users.id` in `AuditLog.actorUserId`.
   - Verify `OrderingService` frictionless QR policy (`requireWaiterApproval === false && tablePinEnabled === false`) and `STALE_MENU_PRICE` / `Idempotency-Key` replay behavior.
   - Add live PostgreSQL RLS tests in `rls-integration.rls-spec.ts` covering `dining_sessions`, `session_guests`, `orders`, `order_items`, and `(tenant_id, idempotency_key)` isolation.
2. **Phase 3 — Step 2: No-App Customer QR Web Menu Completion (`apps/web/src/app/t/[token]/page.tsx`):**
   - Align session policy UI with `qrData.sessionPolicy`: enable frictionless menu browse → cart → **Order Confirmation** review → order submission when neither waiter approval nor table PIN is required, persisting returned `{ guestToken, guestId, sessionId }` into `saveGuestAuth`; keep join code / waiter approval UX active whenever `requireWaiterApproval` or `tablePinEnabled` is enabled.
   - Add an explicit **Order Confirmation** review view inside the Cart Drawer (summary of Table #, items, modifiers, prep notes, total, and _Confirm & Send to Kitchen_ action) plus a crisp **Order Placed** confirmation card (`KOT #`, `Round #`, _Order More_ / _View Status_).
   - Surface clear warnings when `reconcileCartWithLiveMenu` adjusts prices or removes out-of-stock/changed options, and preserve clear 4G network retry behavior without duplicating `Idempotency-Key`.
3. **Phase 3 — Step 3: Staff Assisted Ordering Consolidation (`/dashboard/staff-order` & `/dashboard/waiter`):**
   - Eliminate mock `DEFAULT_CATEGORIES`, `DEFAULT_MENU_ITEMS`, and mock `useFloorData()` usage from `/dashboard/waiter` (either wiring `/dashboard/waiter` cleanly to live `/sessions`, `/menus`, and `/orders/staff` or redirecting/unifying it with `/dashboard/staff-order`), ensuring waiters can select an outlet table, filter Veg/Non-Veg, add modifiers/prep notes, and place/append orders in 2–3 taps.

---

## 7. Explicit Exclusions (Avoiding Scope Creep)

The following items belong to later phases or are excluded from MVP per `prd.md` §5 and **must NOT be modified** during Phase 3:

- **Phase 4 Scope:** Socket.IO Kitchen Display System (`KDS`) UI/audio alerts, `OutboxRelay` worker modifications, `kitchen` `NEW → PREPARING → READY → SERVED` workflows, and 58mm/80mm thermal KOT print formatting.
- **Phase 5 Scope:** Full dining session floor status board (`/dashboard/floor`), split bills across multiple payers, pre-prep cancellation overrides, and table merge/transfer workflows.
- **Phase 6 Scope:** Cashier settlement/GST invoicing (`/dashboard/billing`), Razorpay UPI checkout orchestration, Cash/Card drawer management (`/dashboard/drawer`), and Owner daily reports (`/dashboard/reports`).
- **Out-of-Scope PRD §5 Modules:** Food aggregators (Zomato/Swiggy/ONDC/Magicpin), Inventory/Recipes, CRM/Loyalty/WhatsApp campaigns, Reservations/Waitlist, and Multi-Store franchise features.

---

## 8. Suggested Verification & Test Strategy

1. **API Unit & Contract Tests (`apps/api/test/`):**
   - Verify `OrderingController` permissions (`ORDER_CREATE`, `ORDER_READ`, `SESSION_MANAGE`) and strict DTO validation on counter/delivery/hold routes (`phase3-security.spec.ts` or extending `ordering.service.spec.ts`).
   - Verify double-tap `Idempotency-Key` replay (`idempotentReplay: true`, single order row) and `409 Conflict` when same `Idempotency-Key` is reused with a mutated payload.
   - Verify mid-service menu price changes preserve already-placed `OrderItem` (`basePricePaiseSnapshot`, `unitPricePaise`, `lineTotalPaise`) snapshots while catching stale client `expectedSubtotalPaise` (`409 STALE_MENU_PRICE`).
2. **PostgreSQL Live RLS Tests (`pnpm --filter @autonex/api test:rls`):**
   - Assert `autonex_app` enforces cross-tenant read & write isolation on `dining_sessions`, `session_guests`, `orders`, and `order_items`, and allows separate tenants to use identical client `Idempotency-Key` strings safely under `UNIQUE (tenant_id, idempotency_key)`.
3. **Monorepo Quality Gates:**
   - `pnpm typecheck`, `pnpm lint`, and `pnpm format:check` across all workspace packages.
4. **Live Headless Edge E2E (`http://localhost:3000` + `http://127.0.0.1:4000`):**
   - **Customer QR Flow (`/t/[token]`):** Open QR without login (`requireWaiterApproval = false`), filter Veg/Non-Veg, search, add dish with modifiers & cooking note (_"Jain / less spicy"_), open Cart Drawer → proceed to **Confirm Order** review → submit with network retry / double-click simulation verifying `1` KOT created → verify **Order Placed** view → edit dish price in `/dashboard/menu` and confirm placed order snapshot price remains unchanged → verify Out-of-Stock toggle blocks ordering (`409`).
   - **Guarded Table Policy Flow:** Enable `requireWaiterApproval` / `tablePinEnabled`, verify unauthenticated order is rejected until guest joins with 4-digit join code or waiter approves.
   - **Staff Assisted Ordering (`/dashboard/staff-order` & `/dashboard/waiter`):** Log in as `WAITER`, punch a verbal add-on for the same active table, verify zero mock items and clean KOT Round 2 creation on the same active session.
