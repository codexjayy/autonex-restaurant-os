# Phase 3 — Step 1: Ordering Backend Security & Tenant Hardening Report

**Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS / **ORDINO**  
**Scope:** Phase 3 Step 1 — OrderingController RBAC & permissions, strict DTO validation, client `outletId` bypass elimination, `runInTenantTx` / PostgreSQL RLS refactoring, and live RLS + regression verification (`docs/audit/PHASE_2_NEXT_STEP_AUDIT_REPORT.md`)

---

## 1. Security Fixes Implemented

1. **Permission Enforcement on `OrderingController` (`apps/api/src/modules/ordering/ordering.controller.ts`):**
   - Applied `@RequirePermissions(Permissions.ORDER_READ)` to all 4 read endpoints and `@RequirePermissions(Permissions.ORDER_CREATE)` to all 10 mutation endpoints alongside existing `@Roles(...)` and `TenantStatusGuard`.
   - Verified `WAITER` can read sessions (`ORDER_READ`) and punch dine-in/held tickets (`ORDER_CREATE`), `KITCHEN` can inspect session orders (`ORDER_READ`) while blocked from creating orders (`403`), and `WAITER`/`KITCHEN` are blocked from cashier counter/delivery endpoints.
   - Confirmed `PublicOrderingController` retains `@Public()` and per-route `@Throttle(...)` limits without requiring staff JWTs, preserving customer QR join/order/session flows while `OrderingService.assertResolvedQrOrderingAllowed` rejects `LOCKED` / `SUSPENDED` / `REJECTED` tenants.
2. **LOCKED Tenant Protection:**
   - Verified `TenantStatusGuard` blocks write mutations (`openTableSession`, `placeStaffOrder`, `createCounterOrder`, `createDeliveryOrder`, `updateDeliveryStatus`, `holdTicket`, `recallTicket`) with `403 SUBSCRIPTION_LOCKED` when `tenantStatus === TenantStatus.LOCKED`, while permitting read-only `GET` endpoints.
3. **Eliminated Client `outletId` Fallback Bypass (`OrderingController.resolveTrustedOutlet`):**
   - Removed `principal.outletId ?? dto.outletId` across `createCounterOrder`, `createDeliveryOrder`, and `holdTicket`.
   - Enforced `requireOutletContext(principal)` on every controller handler and explicitly rejected requests supplying a mismatched `dto.outletId !== ctx.outletId` with `403 ForbiddenException` (`ErrorCode.FORBIDDEN`).
4. **Validated DTOs Replacing `@Body() dto: any` (`apps/api/src/modules/ordering/dto/pos-ordering.dto.ts`):**
   - Created `CreateCounterOrderDto`, `CreateDirectDeliveryOrderDto`, `UpdateDeliveryStatusDto`, `HoldTicketDto`, `CounterDeliveryItemDto`, and `InstantPaymentDto` using `class-validator` (`@IsUUID()`, `@IsInt()`, `@Min()`, `@Max()`, `@IsEnum()`, `@IsIn()`, `@Matches()`, `@IsObject()`, `@ValidateNested()`).
   - Added `ParseUUIDPipe` to `POST ordering/hold/:id/recall`.
5. **Counter Instant Payment Safeguard (`CounterTakeawayService`):**
   - Rejects `instantPayment.amountPaise < billTotals.totalPaise` with `BadRequestException` (`ErrorCode.VALIDATION_ERROR`) before marking bills `PAID`.
6. **Hold/Recall Outlet Isolation, Double-Recall Guard & FK Integrity (`HoldRecallService`):**
   - Verifies optional `tableId` belongs to the active `outletId` inside `holdTicket`, validates `currentData.outletId === outletId` in `recallTicket` (`NotFoundException`), and blocks recalling an already-recalled ticket (`ConflictException`).
   - Records `ctx.userId` (`actorUserId`) instead of `staffMembershipId` in `AuditLog.actorUserId` on `HoldRecallService.holdTicket` and `DirectDeliveryService.updateDeliveryStatus`.

---

## 2. Files Changed

- **Created:**
  - `apps/api/src/modules/ordering/dto/pos-ordering.dto.ts`
  - `apps/api/test/phase3-security.spec.ts`
  - `docs/audit/PHASE_3_STEP_1_ORDERING_SECURITY_REPORT.md`
- **Modified:**
  - `apps/api/src/modules/ordering/ordering.controller.ts`
  - `apps/api/src/modules/ordering/counter-takeaway.service.ts`
  - `apps/api/src/modules/ordering/direct-delivery.service.ts`
  - `apps/api/src/modules/ordering/hold-recall.service.ts`
  - `apps/api/test/counter-takeaway-ordering.spec.ts`
  - `apps/api/test/direct-delivery.spec.ts`
  - `apps/api/test/rls-integration.rls-spec.ts`

---

## 3. Endpoint & DTO Changes

| Route                                      | Method  | Guard / Permission Metadata                                                             | Request Validation DTO         | Outlet Context Source                           |
| :----------------------------------------- | :------ | :-------------------------------------------------------------------------------------- | :----------------------------- | :---------------------------------------------- |
| `/api/v1/sessions`                         | `GET`   | `@AllowDuringLockOrSettlement`, `@RequirePermissions(ORDER_READ)`                       | —                              | `requireOutletContext(principal)`               |
| `/api/v1/sessions/open`                    | `POST`  | `@RequirePermissions(ORDER_CREATE)`                                                     | `OpenTableSessionDto`          | `requireOutletContext(principal)`               |
| `/api/v1/sessions/:id/rotate-join-code`    | `POST`  | `@AllowDuringLockOrSettlement`, `@RequirePermissions(ORDER_CREATE)`                     | `ParseUUIDPipe`                | `requireOutletContext(principal)`               |
| `/api/v1/sessions/:id/guests/:gid/approve` | `POST`  | `@AllowDuringLockOrSettlement`, `@RequirePermissions(ORDER_CREATE)`                     | `ParseUUIDPipe`                | `requireOutletContext(principal)`               |
| `/api/v1/sessions/:id/guests/:gid/revoke`  | `POST`  | `@AllowDuringLockOrSettlement`, `@RequirePermissions(ORDER_CREATE)`                     | `ParseUUIDPipe`                | `requireOutletContext(principal)`               |
| `/api/v1/orders/sessions/:sessionId`       | `GET`   | `@AllowDuringLockOrSettlement`, `@RequirePermissions(ORDER_READ)`                       | `ParseUUIDPipe`                | `requireOutletContext(principal)`               |
| `/api/v1/orders/staff`                     | `POST`  | `@RequirePermissions(ORDER_CREATE)`                                                     | `PlaceStaffOrderDto`           | `requireOutletContext(principal)`               |
| `/api/v1/ordering/counter`                 | `POST`  | `@RequirePermissions(ORDER_CREATE)`                                                     | `CreateCounterOrderDto`        | `resolveTrustedOutlet(principal, dto.outletId)` |
| `/api/v1/ordering/delivery`                | `POST`  | `@RequirePermissions(ORDER_CREATE)`                                                     | `CreateDirectDeliveryOrderDto` | `resolveTrustedOutlet(principal, dto.outletId)` |
| `/api/v1/ordering/delivery`                | `GET`   | `@RequirePermissions(ORDER_READ)` (read-only `GET` permitted under `TenantStatusGuard`) | —                              | `requireOutletContext(principal)`               |
| `/api/v1/ordering/delivery/:id/status`     | `PATCH` | `@RequirePermissions(ORDER_CREATE)`                                                     | `UpdateDeliveryStatusDto`      | `requireOutletContext(principal)`               |
| `/api/v1/ordering/hold`                    | `POST`  | `@RequirePermissions(ORDER_CREATE)`                                                     | `HoldTicketDto`                | `resolveTrustedOutlet(principal, dto.outletId)` |
| `/api/v1/ordering/hold`                    | `GET`   | `@RequirePermissions(ORDER_READ)`                                                       | —                              | `requireOutletContext(principal)`               |
| `/api/v1/ordering/hold/:id/recall`         | `POST`  | `@RequirePermissions(ORDER_CREATE)`                                                     | `ParseUUIDPipe`                | `requireOutletContext(principal)`               |

---

## 4. Tenant / RLS Hardening Changes

- **`CounterTakeawayService.createCounterOrder`:** Replaced direct `this.prisma.*` reads (`outlet.findFirst`, `menuItem.findMany`) and `this.prisma.$transaction(...)` with a single atomic `this.prisma.runInTenantTx(..., tenantId)` block passing `tx` to `DailyTokenService.getNextDailyToken(tenantId, outletId, tx)`.
- **`DirectDeliveryService` (`createDeliveryOrder`, `updateDeliveryStatus`, `listDeliveryOrders`):** Wrapped all reads, mutations, and `AuditLog` writes inside `this.prisma.runInTenantTx(..., tenantId)`.
- **`HoldRecallService` (`holdTicket`, `listHeldTickets`, `recallTicket`):** Wrapped all `AuditLog` and table verification operations inside `this.prisma.runInTenantTx(..., tenantId)` with outlet isolation and single-recall enforcement.
- **Live PostgreSQL RLS Tests (`apps/api/test/rls-integration.rls-spec.ts`):**
  - Added integration coverage using non-superuser `autonex_app` verifying:
    - Cross-tenant read isolation returning `0` rows for Tenant A querying Tenant B `dining_sessions`, `session_guests`, `orders`, and `order_items`.
    - Cross-tenant write isolation (`updateMany` on `diningSession` affects `0` rows; `order.create` targeting Tenant B throws under RLS `WITH CHECK`).
    - Tenant-scoped `UNIQUE (tenant_id, idempotency_key)` permitting independent tenants to use matching `idempotencyKey` strings cleanly inside isolated `SET LOCAL` transactions.

---

## 5. Verification & Test Results

### Automated Checks (All Run After Last Code Edit)

| Check                                 | Command                                                                   | Result                                     | Scope                                                                                                                                                                                                                                                                                                                                     |
| :------------------------------------ | :------------------------------------------------------------------------ | :----------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Full API Jest Suite**               | `pnpm --filter @autonex/api test`                                         | **PASS** (`36/36` suites, `284/284` tests) | Includes `phase3-security.spec.ts`, `ordering.service.spec.ts`, `counter-takeaway-ordering.spec.ts`, `direct-delivery.spec.ts`                                                                                                                                                                                                            |
| **Live PostgreSQL RLS Integration**   | `pnpm --filter @autonex/api test:rls`                                     | **PASS** (`1/1` suite, `9/9` tests)        | Live PostgreSQL `18.6` under `autonex_app` role (includes Phase 3 ordering tables)                                                                                                                                                                                                                                                        |
| **Monorepo Typecheck**                | `pnpm typecheck`                                                          | **PASS** (`16/16` tasks succeeded)         | All API, web, and workspace packages                                                                                                                                                                                                                                                                                                      |
| **Monorepo Lint**                     | `pnpm lint`                                                               | **PASS** (`16/16` tasks, `0` errors)       | `@autonex/api` (`310` pre-existing warnings), `@autonex/web`                                                                                                                                                                                                                                                                              |
| **Formatting Check**                  | `pnpm format:check`                                                       | **PASS** (`exit 0`)                        | Re-verified cleanly on final edited codebase & report                                                                                                                                                                                                                                                                                     |
| **Live HTTP Security & Ordering E2E** | `verify-phase3-step1-security.mjs` against `http://127.0.0.1:4000/api/v1` | **PASS** (`exit 0`)                        | Real tenant registration, PIN login, QR ordering + double-tap idempotency replay, Waiter R2 add-on, Waiter/Kitchen RBAC `403`, forged `outletId` `403`, invalid DTO `400`, counter/delivery/hold-recall (`409` double-recall), `inStock=false` `409`, and mid-service price change preserving placed `OrderItem` snapshot (`₹250`/`₹500`) |

---

## 6. Remaining Gaps & Next Scope (Phase 3 Steps 2 & 3)

Per Phase 3 Step 1 scope control, frontend changes were intentionally excluded from this step:

- **Phase 3 Step 2 (`/t/[token]` Customer QR Ordering UI):** Needs alignment with `qrData.sessionPolicy` for frictionless QR ordering (`requireWaiterApproval = false && tablePinEnabled = false`, saving returned `guestToken`), an explicit **Order Confirmation** review screen inside Cart Drawer before sending to kitchen, and a dedicated **Order Placed** confirmation summary (`KOT #`, `Round #`, _Order More_ / _Track Status_).
- **Phase 3 Step 3 (Waiter Assisted Ordering UI Consolidation):** Needs consolidation/wiring of `/dashboard/waiter` (currently using hardcoded `DEFAULT_MENU_ITEMS` and mock `useFloorData()`) with `/dashboard/staff-order` live backend flows.
