# ORDINO — Step 11: Complete V1 Security & Permissions Audit Report

**Date:** 2026-12-10  
**Scope:** Read-only comprehensive security & permissions audit of the complete V1 ORDINO / AutoNex Restaurant OS application (`apps/api`, `apps/web`, `packages/*`, `prisma/rls-policies.sql`, live PostgreSQL RLS state, `.env` variable posture).  
**Rules Observed:** Strictly read-only audit; zero application code, schema, migration, database, or Git modifications were made.

---

## Executive Summary & Severity Tally

The core multi-tenant PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY` on all 45 tenant-scoped tables + `tenants`, non-superuser `autonex_app` with `NOBYPASSRLS`), Argon2id password/PIN hashing, public QR cryptographic verification (`resolve_qr_token_hash`), and public QR guest-order price recalculation are **fundamentally strong**.

However, the audit identified **2 CRITICAL**, **6 HIGH**, **8 MEDIUM**, and **4 LOW** confirmed security & authorization gaps across outlet header isolation, offline sync authorization, Razorpay mock-mode fail-open configuration, financial approval/concurrency controls, JWT lifecycle revocation, and missing `@RequirePermissions` decorators.

| Severity     | Confirmed Count   | Key Highlights                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CRITICAL** | **2**             | 1. `POST /sync/batch` allows `WAITER` to settle any bill across any outlet without payment or permission checks (plus arbitrary-price offline order codepath & cross-outlet bootstrap).<br>2. `RazorpayClientService.getMockModeFlag()` fails open into mock HMAC signing (returning `mockCheckoutHint` signatures to anonymous QR guests) if `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are omitted, even in `NODE_ENV=production`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **HIGH**     | **6**             | 1. `JwtAuthGuard` honors `x-outlet-id` for any outlet of the tenant without checking `Membership`, bypassing outlet isolation for `MANAGER`/`CASHIER`/`WAITER`/`KITCHEN`.<br>2. `PATCH /outlets/:id` lets a `MANAGER` modify any other outlet of the same tenant.<br>3. `CASHIER` can apply up to 100% discounts, void unpaid bills, and issue full refunds without Manager PIN (`ManagerApprovalService.enforceDiscountLimit` has zero callers).<br>4. Concurrent `READ COMMITTED` double-payment and double-refund TOCTOU races (`recordManualPayment`, `issueRefund` lacks row locking & refund `Idempotency-Key`).<br>5. Unvalidated inline body types on `POST /billing/bills/:id/split/equal`, `split/item`, and `POST /auth/manager-approve` bypass `ValidationPipe`; `itemSplitBill` fails to validate item quantities or full item coverage.<br>6. Staff JWTs trust embedded `role` & `membershipId` until expiry without checking DB membership deactivation, demotion, or session revocation (`updateStaff` does not revoke refresh tokens/sessions). |
| **MEDIUM**   | **8**             | Missing `@RequirePermissions` across 39 authenticated routes (`BillingController`, `SubscriptionsController`, `CustomersController`, `OfflineSyncController`, `TenancyController`); `WAITER` access to `POST /billing/sessions/:sessionId/bill`; `CASHIER` override on `PREPARING` items without Manager PIN; `ManagerApprovalService` PIN brute-force (no lockout/throttle); 4-digit QR join code lacks per-session brute-force lockout; direct `this.prisma.*` calls hitting `FORCE RLS` without `runInTenantTx`; `/subscriptions/webhook/:provider` lacks `webhook_events` replay dedupe; `localStorage` access tokens without CSP.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **LOW**      | **4**             | `verifyCustomerRazorpayPayment` scopes `paymentAttempt` by `outletId` instead of `billId`; `MANAGER` can demote/disable peer `MANAGER` or rotate their PIN in `updateStaff`; unauthenticated `POST /auth/super-admin/setup` allowed if `SUPER_ADMIN_SETUP_TOKEN` is unset on fresh deploy; `.env` uses shared/dev placeholder secret checks (`JWT_ACCESS_SECRET === JWT_REFRESH_SECRET` not prohibited in prod env check) + `KitchenGateway` `origin: true` CORS.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **PASS**     | **12 Core Areas** | Global guards (`ThrottlerGuard`, `JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`, `TenantStatusGuard`); live PG `FORCE RLS` (46/46 tenant tables + `tenants`); Argon2id hashing (`19 MiB`); public QR AES-256-GCM + SHA-256 `SECURITY DEFINER` token resolution; guest cross-table isolation; server-side menu pricing on orders; `/webhooks/razorpay` raw-body HMAC + `webhook_events` dedupe; `/kds` Socket.IO JWT-derived rooms; media upload Sharp re-encoding; exception sanitization; `.gitignore` secrets hygiene; zero `dangerouslySetInnerHTML`/`eval` sinks in `apps/web`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

---

## 1. API Authorization & Controller Inventory

Global guard execution order (`apps/api/src/app.module.ts:67-75`):

1. `ThrottlerGuard`
2. `JwtAuthGuard` (`apps/api/src/common/guards/jwt-auth.guard.ts:34-209`)
3. `RolesGuard` (`apps/api/src/common/guards/roles.guard.ts:9-49`)
4. `PermissionsGuard` (`apps/api/src/common/guards/permissions.guard.ts:17-58`)
5. `TenantStatusGuard` (`apps/api/src/common/guards/tenant-status.guard.ts:23-136`)

**Key Guard Mechanics Observed:**

- `@Public()` bypasses `JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`, and `TenantStatusGuard`.
- If a non-public route omits `@Roles(...)`, `RolesGuard` returns `true` (`roles.guard.ts:23-25`).
- If a non-public route omits `@RequirePermissions(...)`, `PermissionsGuard` returns `true` (`permissions.guard.ts:33-35`).
- `PermissionsGuard` grants automatic bypass to `req.user.isSuperAdmin === true` (`permissions.guard.ts:45-47`).

### Complete Controller Authorization Matrix

| Controller & Prefix                                                                                                                | Auth / Decorators                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Coverage & Gaps                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HealthController` (`/health`)                                                                                                     | `@Public()` `GET /health`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | **PASS** — health probe only (`SELECT 1`).                                                                                                                                                                                                                                                                                                                             |
| `RealtimeEventsController` (`/events`)                                                                                             | `@Public() @SkipThrottle() @Sse('stream')`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | **PASS** — manually verifies `JWT_ACCESS_SECRET` from `Authorization` header or `?token=`, re-verifies Super Admin DB status, filters stream strictly by `payload.tenantId` / `payload.outletId` (`realtime-events.controller.ts:22-128`). _(Note: `?token=` query param accepted for browser `EventSource`, may appear in proxy access logs — LOW operational note)._ |
| `AdminController` (`/admin/*`, 25 endpoints)                                                                                       | Class-level `@Roles(SYSTEM_ROLE_SUPER_ADMIN)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **PASS on role gate** (`RolesGuard` also asserts `user.isSuperAdmin === true`, `roles.guard.ts:36-45`). No `@RequirePermissions(Permissions.ADMIN_PLATFORM)` (defense-in-depth omission).                                                                                                                                                                              |
| `AuthController` (`/auth/*`)                                                                                                       | Public: `register`, `login`, `super-admin/setup-status`, `super-admin/setup`, `super-admin/login`, `super-admin/refresh`, `super-admin/logout`, `super-admin/forgot-password`, `super-admin/reset-password`, `staff-pin`, `refresh`, `logout`, `invitations/accept`.<br>Protected: `switch-outlet`, `me`, `sessions`, `sessions/:id/revoke` (no `@Roles`/`@RequirePermissions` — self-scoped by `principal.userId`); `staff` & `invitations` endpoints have `@Roles` + `@RequirePermissions`; `manager-approve` has `@Roles(OWNER, MANAGER, CASHIER, WAITER)` only. | **GAPS** — `manager-approve` lacks `@RequirePermissions` & `@Throttle` and uses unvalidated inline DTO; `super-admin/setup` lacks setup-token requirement when env var omitted.                                                                                                                                                                                        |
| `UsersController` (`/users/me`)                                                                                                    | `GET /users/me` (no `@Roles`/`@RequirePermissions`), `PATCH /users/me` (`@RequirePermissions(USER_READ)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                           | **PASS** — scoped to `principal.userId` (`auth.service.ts:1351-1452`).                                                                                                                                                                                                                                                                                                 |
| `TenancyController` (`/outlet/*`, 4 endpoints)                                                                                     | `@Roles` only (`OWNER`/`MANAGER`/`CASHIER`/all), **NO `@RequirePermissions`**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **MEDIUM** — relies solely on `@Roles`, bypassing `PermissionsGuard`.                                                                                                                                                                                                                                                                                                  |
| `OutletsController` (`/outlets/*`, 5 endpoints)                                                                                    | `GET /`, `GET /:id`: `@RequirePermissions(OUTLET_READ)` (no `@Roles`); `POST /`, `DELETE /:id`: `@Roles(OWNER)` + `@RequirePermissions(OUTLET_CREATE)`; `PATCH /:id`: `@Roles(OWNER, MANAGER)` + `@RequirePermissions(OUTLET_UPDATE)`                                                                                                                                                                                                                                                                                                                               | **HIGH** — `PATCH /outlets/:id` allows `MANAGER` of Outlet A to mutate Outlet B (`tenancy.service.ts:520-652`).                                                                                                                                                                                                                                                        |
| `TenantsController` (`/tenants/current`) & `RolesController` (`/roles`)                                                            | `@RequirePermissions(TENANT_READ)` / `@Roles(OWNER) @RequirePermissions(TENANT_UPDATE)` / `@RequirePermissions(ROLE_READ)`                                                                                                                                                                                                                                                                                                                                                                                                                                          | **PASS** — aligned with `SYSTEM_ROLE_PERMISSIONS`.                                                                                                                                                                                                                                                                                                                     |
| `MenusController` (`/menus/*`, 13 endpoints)                                                                                       | Every route has both `@Roles` and `@RequirePermissions(MENU_READ` or `MENU_WRITE)` (`KITCHEN` allowed only on `GET`, `PATCH items/:id/stock`, `PATCH modifier-options/:id/stock`)                                                                                                                                                                                                                                                                                                                                                                                   | **PASS** — cleanly enforces stock-only access for `KITCHEN`.                                                                                                                                                                                                                                                                                                           |
| `TablesController` (`/tables/*`, 11 endpoints) & `PublicQrController` (`/public/qr/:token`)                                        | Every route in `TablesController` has `@Roles` + `@RequirePermissions(TABLE_READ/WRITE/OPERATIONS)`; `PublicQrController` is `@Public()` + `@Throttle(30/60s)`                                                                                                                                                                                                                                                                                                                                                                                                      | **PASS**.                                                                                                                                                                                                                                                                                                                                                              |
| `OrderingController` (`/sessions*`, `/orders/*`, `/ordering/*`, 13 endpoints) & `PublicOrderingController` (`/public/qr/:token/*`) | Every route in `OrderingController` has both `@Roles` + `@RequirePermissions(ORDER_READ` or `ORDER_CREATE)`; `PublicOrderingController` uses `@Public()` + `@Throttle`                                                                                                                                                                                                                                                                                                                                                                                              | **PASS**.                                                                                                                                                                                                                                                                                                                                                              |
| `SessionsController` (`/sessions/*`, 7 endpoints) & `PublicSessionsController` (`/public/qr/:token/request-bill`)                  | Every route in `SessionsController` has both `@Roles` + `@RequirePermissions` (`ORDER_READ`/`ORDER_CREATE`/`BILLING_MANAGE`)                                                                                                                                                                                                                                                                                                                                                                                                                                        | **MEDIUM** — `CASHIER` permitted to override `PREPARING` items without Manager PIN (`sessions.service.ts:368`).                                                                                                                                                                                                                                                        |
| `KitchenController` (`/kds/*`, 6 endpoints)                                                                                        | Every route has both `@Roles` + `@RequirePermissions(ORDER_READ`/`KITCHEN_UPDATE`/`WASTE_MANAGE)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | **PASS** (checked alongside `kitchen.service.ts`).                                                                                                                                                                                                                                                                                                                     |
| `BillingController` (`/billing/*`, 11 endpoints) & `PublicBillingController` (`/public/qr/:token/bill`, `receipt.pdf`)             | 6 routes (`analytics`, `audit`, `discount`, `void`, `split/equal`, `split/item`) have `@Roles` + `@RequirePermissions(BILLING_MANAGE)`; **5 routes omit `@RequirePermissions`**: `GET bills`, `GET bills/:id`, `GET sessions/:sessionId/bill`, `POST sessions/:sessionId/bill`, `GET bills/:id/receipt.pdf` (and allow `WAITER`)                                                                                                                                                                                                                                    | **HIGH** — `applyAuditedDiscount`/`voidBill` omit manager PIN override; split endpoints use inline DTOs; `WAITER` can hit `POST /sessions/:sessionId/bill`.                                                                                                                                                                                                            |
| `PaymentsController` (`/payments/*`, 5 endpoints), `PublicPaymentsController`, `WebhooksController`                                | All 5 staff routes have `@Roles(OWNER, MANAGER, CASHIER)` + `@RequirePermissions(PAYMENT_MANAGE)`; Public & Webhook are `@Public()` + `@Throttle`                                                                                                                                                                                                                                                                                                                                                                                                                   | **CRITICAL / HIGH** — mock-mode fail-open, double-payment/refund race, unguarded `CASHIER` refunds.                                                                                                                                                                                                                                                                    |
| `ReportsController` (`/reports/*`, 7 endpoints)                                                                                    | Every route has `@Roles(OWNER, MANAGER)` + `@RequirePermissions(REPORTS_READ` or `REPORTS_EXPORT)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **HIGH** (via `x-outlet-id` header override bypassing Manager outlet restriction).                                                                                                                                                                                                                                                                                     |
| `OfflineSyncController` (`/sync/*`, 2 endpoints)                                                                                   | `@Roles` only (`KITCHEN` included on `bootstrap`, `WAITER` included on `batch`); **NO `@RequirePermissions`**                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **CRITICAL** — `RECORD_PAYMENT` lets `WAITER` mark any tenant bill `PAID`.                                                                                                                                                                                                                                                                                             |
| `SubscriptionsController` (`/subscriptions/*`, 11 auth endpoints + 1 public webhook)                                               | `@Roles` only; **NO `@RequirePermissions`**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **MEDIUM** — `MANAGER` can call `POST change-plan`; `CASHIER` can read invoices; webhook lacks dedupe.                                                                                                                                                                                                                                                                 |
| `CustomersController` (`/customers/*`, 18 endpoints) & `PublicFeedbackController`                                                  | `@Roles` only; **NO `@RequirePermissions`** (even though `CUSTOMER_READ`, `CUSTOMER_MANAGE`, `LOYALTY_READ`, `LOYALTY_MANAGE`, `FEEDBACK_READ` exist in `@autonex/permissions`)                                                                                                                                                                                                                                                                                                                                                                                     | **MEDIUM** — missing `@RequirePermissions` (also note `CustomersModule` is outside V1 scope per cleanup roadmap).                                                                                                                                                                                                                                                      |

---

## 2. Detailed Findings by Domain

### Domain 1 & 2: API Authorization & Tenant / Outlet Isolation

#### [CRITICAL] F-01: `OfflineSyncService.processBatchReplay` Allows Waiter to Mark Any Tenant Bill `PAID` Without Payment, Permissions, or Outlet Checks (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/sync/offline-sync.controller.ts:26-30`
  - `apps/api/src/modules/sync/offline-sync.service.ts:99-316`
- **Affected Endpoints:** `POST /api/v1/sync/batch`, `GET /api/v1/sync/bootstrap`
- **Evidence:**
  ```ts
  // offline-sync.controller.ts:26-29
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Post('batch')
  processBatchReplay(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: SyncBatchDto)

  // offline-sync.service.ts:227-257
  case OfflineMutationType.RECORD_PAYMENT: {
    const payload = item.payload as any;
    const billId = payload.billId;
    const existingBill = await tx.bill.findFirst({
      where: { id: billId, tenantId: principal.tenantId },
    });
    ...
    await tx.bill.update({
      where: { id: existingBill.id },
      data: { status: 'PAID' },
    });
  ```
- **Also in `offline-sync.service.ts`:**
  - Line 299 (`TRANSFER_TABLE`): `tx.diningSession.update({ where: { id: sourceSessionId }, data: { tableId: targetTableId } })` does not check `outletId` or table source ownership.
  - Lines 168-190 (`CREATE_ORDER`): reads client-supplied `pricePaise ?? amountPaise ?? 0` rather than DB menu prices (currently fails at runtime on `Prisma.OrderItemCreateWithoutOrderInput` schema mismatch, but remains dangerous dead/broken logic).
  - Lines 53-76 (`GET /sync/bootstrap`): accessible to `KITCHEN` & `WAITER` (`offline-sync.controller.ts:17-18`), does not verify `query.outletId` membership, and attempts to select/return `pinHash` (`offlineStaffAuth`) for all outlet staff (currently fails if queried because column is `staffPinHash`).
- **Exploit Scenario (CONFIRMED):** An authenticated `WAITER` (who lacks `PAYMENT_MANAGE` and `BILLING_MANAGE`) submits `POST /api/v1/sync/batch` with `type: "RECORD_PAYMENT"` and `payload: { billId: "<any bill UUID in any outlet of the tenant>" }`. `Bill.status` flips directly to `'PAID'` with ₹0 `PaymentAttempt`, ₹0 `PaymentAllocation`, `paidPaise: 0`, and zero `AuditLog`.
- **Business Impact:** Direct financial fraud / theft, cross-outlet bill tampering, unrecorded settlements.
- **Recommended Fix:** Remove `WAITER` and disable/rewrite `RECORD_PAYMENT` and `TRANSFER_TABLE` on `POST /sync/batch` (or route them strictly through validated `PaymentsService`/`TableOperationsService` with `@RequirePermissions`, outlet membership validation, and audit logging), and remove `offlineStaffAuth` / `pinHash` export from `GET /sync/bootstrap`.

---

#### [HIGH] F-02: `x-outlet-id` Header Bypasses Per-Outlet Membership Restrictions for Non-Owner Staff (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/common/guards/jwt-auth.guard.ts:143-176`
  - Contrasted with `apps/api/src/modules/auth/auth.service.ts:1454-1518` (`switchOutlet`) and `apps/api/src/modules/reports/reports.service.ts:70-78`
- **Affected Endpoints:** All outlet-scoped endpoints (`GET /reports/*`, `GET/POST /billing/*`, `POST /payments/*`, `POST/PATCH /auth/staff*`, `PATCH /menus/*`, `GET/PATCH /kds/*`, `POST /sessions/*`, etc.)
- **Evidence:**
  ```ts
  // jwt-auth.guard.ts:155-173
  const targetOutlet = await this.prisma.runAsSystemAdmin((db) =>
    db.outlet?.findFirst?.({
      where: {
        id: headerOutletId,
        tenantId: principal.tenantId,
        deletedAt: null,
      },
      select: { id: true, tenantId: true, isActive: true },
    }),
  );
  if (!targetOutlet) { throw new ForbiddenException(...); }
  principal.outletId = targetOutlet.id;
  ```
- **Reproducible Exploit Scenario (CONFIRMED):** In any multi-outlet restaurant tenant (`Tenant T` with `Outlet A` and `Outlet B`), a `CASHIER`, `WAITER`, `KITCHEN`, or `MANAGER` who holds an active `Membership` **only in Outlet A** obtains their JWT for Outlet A, then sends HTTP header `x-outlet-id: <Outlet B UUID>` on any request:
  - `GET /api/v1/reports/overview` (`reports.service.ts:70-78` relies on `principal.outletId` to restrict managers to their assigned outlet!) now returns **Outlet B's confidential revenue & tax data**.
  - `POST /api/v1/payments/bills/:billId/refunds` or `POST /api/v1/auth/staff` now operates on **Outlet B**.
  - Note: Only `STAFF` `OWNER` users are supposed to switch outlets arbitrarily (`auth.service.ts:1475`).
- **Business Impact:** Complete loss of outlet-level isolation in multi-branch restaurants; branch managers/cashiers/waiters/kitchen can view and tamper with sibling branches' financial and operational data.
- **Recommended Fix:** In `JwtAuthGuard`, when `x-outlet-id` differs from the token's `outletId`, allow the override ONLY if `principal.role === StaffRole.OWNER` OR the user has an active, non-deleted `Membership` row for `(userId, tenantId, outletId: headerOutletId)`, and update `principal.role` & `principal.membershipId` to match that outlet's membership (never keeping Outlet A's `MANAGER` role if the user is a `WAITER` in Outlet B!).

---

#### [HIGH] F-03: Cross-Outlet IDOR in `PATCH /outlets/:id` for Outlet Managers (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/tenancy/outlets.controller.ts:44-54`
  - `apps/api/src/modules/tenancy/tenancy.service.ts:520-652`
- **Affected Endpoint:** `PATCH /api/v1/outlets/:id`
- **Evidence:**
  ```ts
  // outlets.controller.ts:44-47
  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.OUTLET_UPDATE)
  @Patch(':id')

  // tenancy.service.ts:533-536
  const existing = await tx.outlet.findFirst({
    where: { id: outletId, deletedAt: null },
  });
  ```
- **Exploit Scenario (CONFIRMED):** A `MANAGER` of Outlet A can send `PATCH /api/v1/outlets/<Outlet B UUID>` (without even needing `x-outlet-id`) and alter Outlet B's `gstin`, `gstRateBps`, `taxMode`, `qrOrderingEnabled`, `tablePinEnabled`, or set `isActive: false` (disabling Outlet B).
- **Business Impact:** Unauthorized tampering with sibling branch configuration, tax compliance settings, and availability.
- **Recommended Fix:** Restrict `PATCH /outlets/:id` for `MANAGER` to outlets where `tx.membership.findFirst({ where: { userId: principal.userId, outletId, role: { in: ['OWNER', 'MANAGER'] }, isActive: true, deletedAt: null } })` succeeds (or match `principal.outletId === outletId` for non-Owner).

---

#### [MEDIUM] F-04: Direct `this.prisma.*` Calls Outside `runInTenantTx` Blocked by `FORCE ROW LEVEL SECURITY` (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/auth/manager-approval.service.ts:149-157`
  - `apps/api/src/modules/reports/reports.service.ts:80-98`
- **Affected Behavior:** `ManagerApprovalService.enforceDiscountLimit` and `ReportsService.resolveReportContext`
- **Evidence:**
  ```ts
  // manager-approval.service.ts:149
  const settings = await this.prisma.outletSettings.findUnique({ ... });

  // reports.service.ts:81, 90
  const tenant = await this.prisma.tenant.findUnique({ ... });
  const outlet = await this.prisma.outlet.findFirst({ ... });
  ```
  `this.prisma` uses `appClient` (`autonex_app`, `NOBYPASSRLS`) **without** `runInTenantTx` (`set_config('app.current_tenant_id', ...)`). Because `tenants`, `outlets`, and `outlet_settings` have `FORCE ROW LEVEL SECURITY`, PostgreSQL returns `null` when `app.current_tenant_id` is unset!
- **Business Impact:** `reports.service.ts` silently falls back to hardcoded `outletName = 'All Outlets'`/`'Main Branch'` and `timezone = 'Asia/Kolkata'` even for single-outlet reports, and `enforceDiscountLimit` (if wired) would ignore custom outlet discount ceilings. _(Confirmed non-failing for security — fails closed returning null — but breaks configuration fidelity)._
- **Recommended Fix:** Execute both lookups inside `this.prisma.runInTenantTx(..., tenantId)`.

---

#### [MEDIUM] F-05: 39 Authenticated Staff Endpoints Omit `@RequirePermissions(...)` (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/billing/billing.controller.ts:29, 45, 64, 73, 105` (5 routes)
  - `apps/api/src/modules/customers/customers.controller.ts:28-197` (18 routes)
  - `apps/api/src/modules/subscriptions/subscriptions.controller.ts:29-69, 90-128` (11 routes)
  - `apps/api/src/modules/tenancy/tenancy.controller.ts:16-42` (4 routes)
  - `apps/api/src/modules/sync/offline-sync.controller.ts:17-30` (2 routes — covered in F-01)
  - `apps/api/src/modules/auth/auth.controller.ts:397-415` (`manager-approve`)
  - Plus `AdminController` (`/admin/*`) omits `@RequirePermissions(Permissions.ADMIN_PLATFORM)`.
- **Evidence:** `PermissionsGuard` (`permissions.guard.ts:33-35`) returns `true` when `@RequirePermissions` is not specified, directly violating `docs/CONTRIBUTING.md` Rule #4 ("Enforce permissions on all controller routes using `@RequirePermissions(...)` alongside `@Roles(...)`").
- **Recommended Fix:** Add explicit `@RequirePermissions(...)` decorators to every controller method listed above and add an automated controller metadata test verifying zero non-`@Public()` routes (other than self-profile/session routes) lack `@RequirePermissions`.

---

#### [PASS] Database Row-Level Security (RLS), `runAsSystemAdmin` & Socket.IO `/kds` Isolation

- **Live PostgreSQL Verification (`autonex` database, 2026-12-10):**
  - Queried `pg_tables`, `pg_class`, `pg_policies`, and `pg_roles` on live PostgreSQL:
    - All **45 tables** containing `tenant_id` plus `tenants` (**46 tables total, 47 policies**) have `rowsecurity = true`, `relforcerowsecurity = true`, and fail-closed `USING`/`WITH CHECK` policies referencing `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`.
    - Runtime role `autonex_app` has `rolsuper = false`, `rolbypassrls = false`, `rolcreaterole = false`, `rolcreatedb = false`.
    - `applyTenantQueryGuard` (`packages/database/src/tenant-guard.ts:84-277`) enforces Layer 1 tenant checks inside `runInTenantTx`. _(Defense-in-depth note: nested Prisma relation writes are not rewritten by `applyTenantQueryGuard`, but PostgreSQL `FORCE RLS` blocks cross-tenant nested writes at Layer 2)._
- **`runAsSystemAdmin` Review:** Used cleanly for `AdminModule` (gated by `@Roles(SYSTEM_ROLE_SUPER_ADMIN)` + live DB `isSuperAdmin` check), pre-auth login/refresh/reset flows (`AuthService`), `OutboxRelayService` background worker (`FOR UPDATE SKIP LOCKED` publishing only to `kdsKitchenRoom(tenantId, outletId)` / `kdsStaffRoom(tenantId, outletId)`), payment/subscription webhook ingestion, `ReconciliationService`, and `ManagerApprovalService`.
- **`KitchenGateway` (`/kds`, `apps/api/src/modules/kitchen/kitchen.gateway.ts:68-204`):** Verifies `JWT_ACCESS_SECRET` on socket connection, enforces non-empty `tenantId`/`outletId` and `ALLOWED_KDS_WS_ROLES`, and joins rooms constructed solely from signed JWT claims (`kdsStaffRoom` / `kdsKitchenRoom`). _(Minor LOW note: WebSocket handshake `cors: { origin: true, credentials: true }` at line 41 should be aligned to `CORS_ORIGIN`, and `tenantStatus` relies on JWT snapshot during 15m TTL)._

---

### Domain 3: Role Permissions vs V1 Business Requirements

PRD Role Model (`prd.md:23-25, 62-65, 92`): **Owner/Manager**, **Cashier (Counter)**, **Waiter**, **Kitchen**.

#### [HIGH] F-06: `CASHIER` Can Apply 100% Discounts, Void Unpaid Bills, and Issue Full Refunds Without Manager PIN (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/billing/billing.controller.ts:83-103`
  - `apps/api/src/modules/billing/billing.service.ts:520-539, 864-1062, 1064-1142`
  - `apps/api/src/modules/payments/payments.controller.ts:62-71`
  - `apps/api/src/modules/payments/payments.service.ts:1129-1285`
  - `apps/api/src/modules/auth/manager-approval.service.ts:137-190` (dead / uncalled!)
- **Affected Endpoints:** `POST /api/v1/billing/bills/:id/discount`, `POST /api/v1/billing/sessions/:sessionId/bill`, `POST /api/v1/billing/bills/:id/void`, `POST /api/v1/payments/bills/:billId/refunds`
- **Evidence:** `ManagerApprovalService.enforceDiscountLimit` implements role-based discount caps (`maxCashierDiscountPercent = 5%`, `maxManagerDiscountPercent = 20%`, Manager PIN override for exceptions), **but repository grep proves it has zero callers anywhere in `apps/api/src`**. In `BillingService.applyAuditedDiscount` (`billing.service.ts:870-919`), any `CASHIER` can submit `discountPercentBps: 10000` (100%) and set a bill total to `₹0` (auto-marking it `PAID` via `computeBillPaymentProgress` if `totalPaise === 0`, or voiding any unpaid bill, or issuing full refunds up to `netPaidBillPaise`).
- **Business Impact:** Major billing leakage and cashier fraud vector — violates PRD Goal ("zero billing leakage", `prd.md:23`).
- **Recommended Fix:** Inject `ManagerApprovalService` into `BillingService` and `PaymentsService`; require `enforceDiscountLimit` on `discount` / `generateOrRefreshBill`, and require `ManagerApprovalService.authorizeAction` (`VOID_AFTER_KOT` / `REFUND_BILL`) whenever `CASHIER` voids a bill or issues a refund above configured thresholds (or require `MANAGER`/`OWNER` role for refunds/voids).

---

#### [MEDIUM] F-07: `WAITER` Can Invoke `POST /billing/sessions/:sessionId/bill` Despite Lacking `BILLING_MANAGE` Permission (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/billing/billing.controller.ts:29-81, 105-116`
  - `packages/permissions/src/index.ts:325-335` (`StaffRole.WAITER` does NOT include `Permissions.BILLING_MANAGE`)
- **Affected Endpoints:** `POST /api/v1/billing/sessions/:sessionId/bill` (and read routes `GET /billing/bills`, `GET /billing/bills/:id`, `GET /billing/sessions/:sessionId/bill`, `GET /billing/bills/:id/receipt.pdf`)
- **Evidence:** Because these 5 routes omit `@RequirePermissions(Permissions.BILLING_MANAGE)`, `WAITER` passes `RolesGuard` and `PermissionsGuard`. While `BillingService` blocks `WAITER` from applying discounts (`billing.service.ts:521`), `WAITER` can generate bills, refresh open bills, and lock `ACTIVE` sessions into `BILL_REQUESTED`.
- **Recommended Fix:** Decide cleanly whether `WAITER` needs read-only bill lookup (if so, add a dedicated `BILLING_READ` permission), and remove `WAITER` from `POST /billing/sessions/:sessionId/bill` (since Waiter already has `POST /sessions/:id/request-bill` with `ORDER_CREATE`) OR require `BILLING_MANAGE` on bill generation/mutation.

---

#### [MEDIUM] F-08: `CASHIER` Can Modify `PREPARING` Order Items Without Manager Approval Override (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/sessions/sessions.controller.ts:44-54`
  - `apps/api/src/modules/sessions/sessions.service.ts:46-50, 368-383`
  - `packages/permissions/src/index.ts:305-324` (`CASHIER` does NOT have `Permissions.APPROVAL_MANAGE`)
- **Affected Endpoint:** `PATCH /api/v1/sessions/:id/orders/:orderId/items`
- **Evidence:** `PREPARING_OVERRIDE_ROLES` (`sessions.service.ts:46-50`) permits `CASHIER` alongside `OWNER` and `MANAGER` to cancel/reduce items already in `PREPARING` status simply by passing a 3-char `reason` string — without `ManagerApprovalService` PIN verification and despite `CASHIER` lacking `APPROVAL_MANAGE`.
- **Recommended Fix:** Remove `CASHIER` from `PREPARING_OVERRIDE_ROLES` (or require a valid `managerPin` verified via `ManagerApprovalService` when `CASHIER`/`WAITER` overrides `PREPARING` items).

---

#### [PASS] Verified Role Boundaries

- **`KITCHEN`:** Strictly limited to `GET /kds/orders*`, `POST /kds/orders/:id/acknowledge`, `PATCH /kds/orders/:id/status`, `GET/POST /kds/waste`, `GET /menus*`, `PATCH /menus/items/:id/stock`, `PATCH /menus/modifier-options/:id/stock`, `GET /sync/bootstrap`, `GET /outlet/overview`. Blocked from creating/editing/deleting menu items (`MENU_WRITE` controller `@Roles` excludes `KITCHEN`), billing, payments, reports, sessions, tables, and staff (`403 Forbidden`).
- **Manager -> Owner Privilege Escalation:** Blocked across `createStaff`, `updateStaff`, and `createInvitation` (`auth.service.ts:1651, 1733, 1751, 1847`).
- **Subscription Cancel & Tenant Settings Update:** `POST /subscriptions/cancel`, `POST /outlets`, `DELETE /outlets/:id`, `PATCH /outlet/profile`, `PATCH /tenants/current` restricted to `OWNER` (`RolesGuard`). _(Note: `POST /subscriptions/change-plan` allows `MANAGER` — MEDIUM governance tightening recommended to restrict plan changes to `OWNER`)._

---

### Domain 4: Public QR & Guest Security

#### [MEDIUM] F-09: 4-Digit Table Join Code Lacks Per-Session Brute-Force Lockout (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/ordering/public-ordering.controller.ts:13-17` (`@Throttle({ default: { limit: 20, ttl: 60_000 } })`)
  - `apps/api/src/modules/ordering/ordering.service.ts:66-68, 1057-1071`
- **Affected Endpoint:** `POST /api/v1/public/qr/:token/join`
- **Evidence:** Table `joinCode` is a random 4-digit code (`randomInt(1000, 10000)` = 9,000 combinations, TTL 15 minutes in `JOIN_CODE_TTL_MS`). `joinSessionViaQr` enforces constant-time comparison (`verifyJoinCodeMatches`), expiry, and revocation, **but has no failed-attempt counter per `diningSession`**. An attacker rotating source IPs (or bypassing per-IP throttling) faces zero per-session lockout and can join an occupied table and inject orders onto another diner's tab.
- **Recommended Fix:** Track `failedJoinAttempts` / temporary lockout or automatic join-code invalidation/alert after e.g. 5–10 failed join attempts per `DiningSession`.

---

#### [LOW] F-10: `verifyCustomerRazorpayPayment` Matches `paymentAttempt` by `outletId` Instead of Scoped `billId` (CONFIRMED)

- **Files & Lines:** `apps/api/src/modules/payments/payments.service.ts:813-890`
- **Affected Endpoint:** `POST /api/v1/public/qr/:token/payments/razorpay/verify`
- **Evidence:** `verifyCustomerRazorpayPayment` resolves `ctx.billId` for the guest's table, but `verifyGatewayCheckoutInternal` omits `billId` from the query:
  ```ts
  const attempt = await tx.paymentAttempt.findFirst({
    where: {
      gatewayOrderId: params.dto.razorpayOrderId,
      outletId: params.outletId,
    },
  });
  ```
- **Recommended Fix:** Pass `expectedBillId?: string` into `verifyGatewayCheckoutInternal` and include `...(expectedBillId ? { billId: expectedBillId } : {})` in the query.

---

#### [PASS] Public QR & Guest Controls Verified

- **QR Tokens (`packages/auth/src/index.ts:115-142`, `tables.service.ts:898-919`):** 256-bit `randomBytes(32)` tokens encrypted with AES-256-GCM at rest (`tokenEnc`) and indexed via SHA-256 hash (`tokenHash`). Lookup goes through `SECURITY DEFINER` PostgreSQL function `resolve_qr_token_hash()`, enforcing active QR, `revoked_at IS NULL`, active table, active outlet, and non-suspended/rejected tenant.
- **Guest Tokens & Cross-Table Isolation (`ordering.service.ts:1082-1253`, `billing.service.ts:712-804`, `sessions.service.ts:548-597`):** 256-bit opaque `guestToken` stored strictly as SHA-256 hash (`guestTokenHash`) and queried with `where: { sessionId: session.id, guestTokenHash }`. Cross-table token reuse is rejected (`403 GUEST_NOT_APPROVED`), verified in live PostgreSQL test `step10-guest-audit-fk.rls-spec.ts`.
- **Guest Order Integrity (`ordering.service.ts:155-493`, `dto/place-order.dto.ts`):** `PlaceCustomerOrderDto` has no price fields; server fetches live menu item/modifier prices, verifies `inStock`, `isActive`, and `outletId`, enforces quantity `[1, 50]` and item count `[1, 50]`, requires 8–120 char `Idempotency-Key` (unique `(tenantId, idempotencyKey)`), and blocks orders when `BILL_REQUESTED` or `SETTLED`. `GET /public/qr/:token` (`tables.service.ts:927-1075`) leaks no guest names, join codes, or staff PII. `GET /public/qr/:token/bill` & `receipt.pdf` require valid `x-guest-token` (or `?guestToken=` on PDF download — LOW note: prefer short-lived header/cookie download token if sensitive).

---

### Domain 5: Financial Security

#### [CRITICAL] F-11: Razorpay Client Silently Fails Open Into Mock Signature Mode When API Keys Are Absent, Even in Production (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/payments/razorpay-client.service.ts:29-54, 77-98, 104-122`
  - `apps/api/src/modules/payments/payments.service.ts:674-701`
  - `apps/api/src/common/config/env.validation.ts:130-138`
- **Affected Endpoints:** `POST /api/v1/public/qr/:token/payments/razorpay/order`, `POST /api/v1/public/qr/:token/payments/razorpay/verify`, `POST /api/v1/payments/bills/:billId/razorpay/order`, `POST /api/v1/payments/razorpay/verify`
- **Evidence:**
  ```ts
  // razorpay-client.service.ts:30, 46-54
  const MOCK_KEY_SECRET = 'mock_razorpay_key_secret_for_dev_tests';
  ...
  getMockModeFlag(): boolean {
    return this.isMockMode || !this.keyId || !this.keySecret;
  }
  private resolveCheckoutSecret(): string | null {
    if (this.keySecret) return this.keySecret;
    if (this.getMockModeFlag()) return MOCK_KEY_SECRET;
    return null;
  }
  ```
  Even though `env.validation.ts:135-137` evaluates `RAZORPAY_MOCK_MODE` to `false` when `NODE_ENV === 'production'` (unless `RAZORPAY_MOCK_MODE === 'true'`), **`RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are optional in `env.validation.ts:130-131`**, and **`RazorpayClientService.getMockModeFlag()` returns `true` whenever `!this.keyId || !this.keySecret` regardless of `NODE_ENV`!**
- **Exploit Scenario (CONFIRMED):** If a production deployment starts with `NODE_ENV=production` without `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` configured (e.g., cash/manual-UPI restaurant or misconfigured deploy):
  1. An anonymous diner scans a table QR, orders ₹5,000 of food, requests the bill, and calls `POST /api/v1/public/qr/:token/payments/razorpay/order`.
  2. `PaymentsService.initiateGatewayOrderTx` (`payments.service.ts:694-700`) returns **`mockCheckoutHint: { razorpayOrderId, razorpayPaymentId, razorpaySignature }`** computed using the hardcoded constant `MOCK_KEY_SECRET`.
  3. The diner immediately submits those exact values to `POST /api/v1/public/qr/:token/payments/razorpay/verify`.
  4. `verifyCheckoutSignature()` validates the signature against `MOCK_KEY_SECRET` -> **marks the ₹5,000 restaurant bill `PAID` and frees the table without any payment**.
- **Business Impact:** Complete payment bypass on guest QR checkout in any production instance missing Razorpay credentials or with `RAZORPAY_MOCK_MODE=true`.
- **Recommended Fix:**
  1. Hard-block `RAZORPAY_MOCK_MODE=true` in `env.validation.ts` whenever `NODE_ENV === 'production'`.
  2. In `RazorpayClientService`, throw `ServiceUnavailableException` (`GATEWAY_NOT_CONFIGURED`) if `NODE_ENV === 'production'` and `!this.keyId || !this.keySecret`; NEVER fall back to mock mode or `MOCK_KEY_SECRET` in production, and NEVER emit `mockCheckoutHint` outside `development`/`test`.

---

#### [HIGH] F-12: Double-Payment & Double-Refund Concurrency Races (No Row Lock, Two-Tx TOCTOU, No Refund Idempotency) (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/payments/payments.service.ts:155-250, 448-545, 1139-1281`
  - `apps/api/src/modules/payments/payments.controller.ts:62-71`
  - `apps/api/src/common/prisma/prisma.service.ts:170`
- **Affected Endpoints:** `POST /api/v1/payments/bills/:billId/manual`, `POST /api/v1/payments/bills/:billId/refunds`, `POST /api/v1/payments/bills/:billId/razorpay/order`
- **Evidence:**
  1. `runInTenantTx` executes at PostgreSQL's default `READ COMMITTED` isolation without `SELECT ... FOR UPDATE` on `bills` or `payment_attempts`.
  2. In `recordManualPayment` (`payments.service.ts:466-524`) + `applyPaymentSuccessTx` (`lines 157-250`): two concurrent requests with distinct `Idempotency-Key` headers (e.g., two cashiers or double-click with fresh client key) both read `bill.paidPaise = 0, currentDue = totalPaise`, both insert `PaymentAllocation(allocatedPaise = totalPaise)`, and both write `paidPaise: bill.paidPaise + allocatedPaise`, causing **two `SUCCEEDED` `PaymentAttempt`s and two `PaymentAllocation`s summing to `2x totalPaise`**, or if `applyPaymentSuccessTx` uses stale `bill.paidPaise`, `paidPaise` corrupts relative to `SUM(payment_allocations)`.
  3. In `issueRefund` (`payments.service.ts:1139-1281`): checks `maxAllowed` in Transaction 1 (lines 1139-1180), leaves the transaction to call `razorpayClient.createRefund()` (line 1184), then updates `bill.refundedPaise = pre.bill.refundedPaise + pre.refundAmount` in Transaction 2 (lines 1192-1222). Additionally, `POST /payments/bills/:billId/refunds` **does not accept or enforce `Idempotency-Key`**. Concurrent refund clicks trigger duplicate external Razorpay refunds and corrupt `bill.refundedPaise`.
- **Business Impact:** Double-charging/double-refunding customers, corrupted ledger balances (`SUM(allocations) != bill.paidPaise`).
- **Recommended Fix:** Acquire a row lock (`SELECT id FROM bills WHERE id = ... FOR UPDATE`) at the start of `recordManualPayment`, `applyPaymentSuccessTx`, and `issueRefund` (or execute atomic conditional `UPDATE bills SET paid_paise = paid_paise + $amt WHERE id = $id AND total_paise - (paid_paise - refunded_paise) >= $amt RETURNING ...`), enforce `Idempotency-Key` on `issueRefund` (`Refund.idempotencyKey` unique index), and create a `PENDING` `Refund` reservation row in Tx 1 before calling Razorpay.

---

#### [HIGH] F-13: Split-Bill Endpoints Bypass `ValidationPipe` and `itemSplitBill` Allows Missing/Negative Items & 500s (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/billing/billing.controller.ts:118-155`
  - `apps/api/src/modules/billing/split-bill.service.ts:59-64, 282-370`
  - `packages/shared/src/billing.ts:600-654`
- **Affected Endpoints:** `POST /api/v1/billing/bills/:id/split/equal`, `POST /api/v1/billing/bills/:id/split/item`
- **Evidence:**
  ```ts
  // billing.controller.ts:124 & 143
  @Body() dto: { splitCount: number }
  @Body() dto: { splitCount: number; assignments: any[] }
  ```
  Inline TypeScript object literal types compile to `Object` metadata, causing NestJS `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` to skip all payload validation.
  Furthermore, `SplitBillService.itemSplitBill` (`split-bill.service.ts:342-358`) and `calculateItemSplitBills` (`packages/shared/src/billing.ts:600-654`) **do not check**:
  - Whether `splitCount` is an integer in `[2, 20]` (invalid `splitCount` throws plain `Error` -> HTTP `500` instead of `400`),
  - Whether each assignment's `quantity` is a positive integer `>= 1` and `<= line.quantity`,
  - Whether the sum of assigned quantities for EVERY `orderItemId` on the parent bill equals `line.quantity`! Submitting `assignments: []` or dropping 1 of 2 items produces child bills whose total is **less than the parent bill**, while locking the parent bill as `splitType = ITEM_SPLIT`!
- **Business Impact:** Silent revenue loss via under-billed split child bills; `500` crashes on malformed split requests.
- **Recommended Fix:** Create proper `class-validator` DTOs (`EqualSplitBillDto`, `ItemSplitBillDto` with `@ValidateNested`, `@IsUUID`, `@IsInt`, `@Min(1)`), and strictly verify in `SplitBillService.itemSplitBill` that total assigned quantity for every `BILL_LINE` item equals `line.quantity` before committing.

---

#### [MEDIUM] F-14: SaaS Subscription Webhook (`/subscriptions/webhook/:provider`) Lacks Replay Deduplication (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/subscriptions/subscriptions.controller.ts:71-88`
  - `apps/api/src/modules/subscriptions/subscriptions.service.ts:1825-1864`
- **Affected Endpoint:** `POST /api/v1/subscriptions/webhook/:provider`
- **Evidence:** Unlike `WebhooksController` + `PaymentsService.handleRazorpayWebhook` (which verifies `req.rawBody` strictly and deduplicates via `webhook_events`), `SubscriptionsController.processWebhook` falls back to `JSON.stringify(payload)` if `req.rawBody` is absent and `processSubscriptionWebhook` performs **no `webhook_events` deduplication** — replaying an old captured `subscription.activated`/`subscription.charged` webhook repeatedly resets `currentPeriodEnd = now + 30d`.
- **Recommended Fix:** Require `req.rawBody` and record/deduplicate provider event IDs in `webhook_events` atomically inside `processSubscriptionWebhook`.

---

#### [PASS] Financial Controls Verified

- `WebhooksController` (`webhooks.controller.ts:22-33` + `payments.service.ts:927-1127`): Verifies HMAC-SHA256 over raw request bytes (`req.rawBody` enabled in `main.ts:17`), uses `timingSafeEqual`, fails closed when `RAZORPAY_WEBHOOK_SECRET` is unset (`razorpay-client.service.ts:69-75`), persists failed signatures, and deduplicates via `webhook_events`.
- **AuditLog Integrity:** Zero `update` or `delete` calls exist on `auditLog` across the entire application (`audit_logs` is append-only).
- **Integer Paise:** Bill generation, split math (`calculateEqualSplitBills` remainder distribution), GST, and refunds consistently use integer paise arithmetic via `packages/shared/src/billing.ts`.

---

### Domain 6: Authentication & Sensitive Data Handling

#### [HIGH] F-15: Staff Access JWTs Bypass Live Membership Active/Role Checks & `updateStaff` Does Not Revoke Sessions (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/common/guards/jwt-auth.guard.ts:99-141`
  - `apps/api/src/modules/auth/auth.service.ts:1248-1267, 1732-1819`
- **Affected Scope:** All staff endpoints & `PATCH /api/v1/auth/staff/:membershipId`, `POST /api/v1/auth/refresh`
- **Evidence:**
  1. `JwtAuthGuard` queries PostgreSQL for `liveAdmin` when `isSuperAdmin === true`, and queries `liveTenant.status` for tenant users — **but NEVER checks whether the staff user's `Membership` is still active (`isActive`, `deletedAt`, current `role`) or `User.isActive` / `passwordChangedAt` / `Session.revokedAt`** (`jwt-auth.guard.ts:130-141`).
  2. When an Owner deactivates or demotes a staff member via `PATCH /auth/staff/:membershipId` (`auth.service.ts:1774-1818`), **`updateStaff` never revokes active `RefreshToken` or `Session` rows** for that user/membership!
  3. Furthermore, in `AuthService.refresh()` (`auth.service.ts:1248-1249`): `activeMembership` matches `{ m.tenantId === existing.tenantId && !m.deletedAt }` without verifying the specific `outletId`/membership that issued the token — if a multi-outlet staff member is fired from Outlet A while still active in Outlet B, refreshing an Outlet A token silently rotates to Outlet B without error, while their old Outlet A JWT keeps working for up to 15 minutes with stale role claims.
- **Business Impact:** Terminated or demoted employees retain full API access under their old role for up to 15 minutes (`JWT_ACCESS_TTL`) and active sessions are not invalidated upon deactivation.
- **Recommended Fix:** In `updateStaff` (on `isActive === false` or `role` change), immediately revoke active `RefreshToken` and `Session` rows for `target.userId` (scoped to tenant/membership); in `JwtAuthGuard`, fetch the user's live `membership` (e.g., cached briefly or indexed PK lookup on `principal.membershipId`) and enforce `isActive && !deletedAt` plus `principal.role === membership.role` (and `user.isActive && !user.deletedAt`).

---

#### [MEDIUM] F-16: `ManagerApprovalService` Has No Failed PIN Lockout and `POST /auth/manager-approve` Lacks `@Throttle` (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/modules/auth/auth.controller.ts:397-415`
  - `apps/api/src/modules/auth/manager-approval.service.ts:56-102`
- **Affected Endpoint:** `POST /api/v1/auth/manager-approve` (plus any future caller of `ManagerApprovalService.authorizeAction` / `enforceDiscountLimit`)
- **Evidence:** `staffPinLogin` increments `membership.failedAttempts` and locks for 15 minutes after 5 failed PIN attempts (`auth.service.ts:1128-1146`). By contrast, `ManagerApprovalService.authorizeAction` loops over all active `MANAGER`/`OWNER` memberships in the outlet and throws `401` on mismatch **without incrementing `failedAttempts` or triggering `lockedUntil`**, and `POST /auth/manager-approve` has only the global rate limit (`300 req/min` in `.env`) and uses an inline unvalidated body type (`{ actionType: any; managerPin: string; reason: string; metadata?: any }`). Note a 4-digit PIN has only 10,000 values.
- **Recommended Fix:** Add strict `@Throttle({ default: { limit: 5, ttl: 60_000 } })` + a validated `class-validator` DTO (`ManagerApproveDto`) on `POST /auth/manager-approve`, and track per-requestor / per-outlet failed manager-PIN attempts in `ManagerApprovalService` to lock/block repeated guessing.

---

#### [MEDIUM] F-17: Access & Refresh Tokens Exposed to Browser JavaScript (`localStorage` + JSON Response Body) Without CSP (CONFIRMED)

- **Files & Lines:**
  - `apps/web/src/lib/api-client.ts:163-164` (`autonex_auth_session`, `autonex_super_admin_session`)
  - `apps/api/src/modules/auth/auth.controller.ts:150, 163, 273` (`return { ...result, csrfToken }`, where `result` includes `refreshToken`)
  - `apps/web/next.config.mjs:13-29`
- **Evidence:** While the backend sets `httpOnly` refresh cookies (`anx_refresh` / `anx_sa_refresh`) and checks `x-csrf-token` when cookie auth is used (`auth.controller.ts:120-138`), it also returns `refreshToken` in JSON bodies (`login`, `register`, `refresh`, `switch-outlet`, `staff-pin`), and `apps/web` stores `accessToken` in `localStorage` while `next.config.mjs` omits a `Content-Security-Policy` header. (No `dangerouslySetInnerHTML` or `eval(` sinks were found in `apps/web/src`, keeping immediate XSS surface low).
- **Recommended Fix:** Omit `refreshToken` from JSON responses when serving browser clients (relying solely on the `httpOnly` cookie + CSRF header), store access tokens in memory when feasible, and add a strict `Content-Security-Policy` header in `apps/web/next.config.mjs`.

---

#### [LOW] F-18: Peer Manager PIN Reset & Self-Modification in `updateStaff` (CONFIRMED)

- **File & Lines:** `apps/api/src/modules/auth/auth.service.ts:1732-1819`
- **Evidence:** `updateStaff` prevents a `MANAGER` from promoting to or modifying an `OWNER`, **but does not prevent one `MANAGER` from resetting another `MANAGER`'s `staffPinHash`, demoting them, or disabling their account**.
- **Recommended Fix:** Restrict modifying/deactivating/PIN-resetting `MANAGER` memberships to `OWNER` (or allow a `MANAGER` only to manage `CASHIER`, `WAITER`, `KITCHEN`).

---

#### [LOW] F-19: Conditional Unauthenticated `POST /auth/super-admin/setup` When `SUPER_ADMIN_SETUP_TOKEN` Is Unset (CONFIRMED)

- **Files & Lines:** `apps/api/src/modules/auth/auth.service.ts:805-852`
- **Evidence:** When `SUPER_ADMIN_SETUP_TOKEN` is not configured in the environment AND no Super Admin row exists yet (e.g., `SUPER_ADMIN_EMAIL`/`SUPER_ADMIN_PASSWORD` omitted at first boot), `@Public() POST /auth/super-admin/setup` allows creating the platform Super Admin without any setup secret (`if (configuredSetupToken)` is skipped).
- **Recommended Fix:** In `NODE_ENV=production`, require `SUPER_ADMIN_SETUP_TOKEN` (fail closed with `403` if unconfigured) before permitting `setupInitialSuperAdmin`.

---

#### [LOW] F-20: Environment & Socket CORS Defense-in-Depth Items (CONFIRMED)

- **Files & Lines:**
  - `apps/api/src/common/config/env.validation.ts:69-98`
  - `apps/api/src/modules/kitchen/kitchen.gateway.ts:40-43`
- **Evidence:**
  1. `env.validation.ts` enforces min 32 chars and non-`dev_only_*` in `production`, but does not enforce `JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET` or `JWT_ACCESS_SECRET !== QR_SIGNING_SECRET`.
  2. `.env` check (read-only metadata only; secret values not inspected/printed): `.env` is correctly git-ignored (`.gitignore`), and dev `JWT_*`, `QR_SIGNING_SECRET`, and `SUPER_ADMIN_PASSWORD` use `dev_only_*`/`DEV_PLACEHOLDER` values expected for local development (`NODE_ENV=development`). Must be rotated before any production deployment.
  3. `KitchenGateway` (`kitchen.gateway.ts:41`) sets `cors: { origin: true, credentials: true }` instead of reading `CORS_ORIGIN`.
- **Recommended Fix:** Assert distinct secrets (`JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET !== QR_SIGNING_SECRET`) in production `env.validation.ts`, and bind `KitchenGateway` CORS origin to the configured `CORS_ORIGIN` allowlist.

---

## 3. Verification Controls Summary (`PASS`)

| Security Control                            | Verified Evidence                                                                                                                                                                                                                                              |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PostgreSQL RLS & `FORCE RLS`**            | All 45 `tenant_id` tables + `tenants` have `rowsecurity = true`, `force_rls = true`, and fail-closed `current_setting` policies; `autonex_app` has `NOBYPASSRLS` (verified live on `autonex`).                                                                 |
| **Password & PIN Cryptography**             | Argon2id (`19 MiB`, `t=2`, `p=1`) via `@node-rs/argon2` (`packages/auth/src/index.ts:27-94`); timing-safe legacy `scrypt` fallback + automatic `needsRehash`.                                                                                                  |
| **Account Lockout & Auth Refresh Reuse**    | 5-attempt lockout (15m) on `login` and `staffPinLogin` (`auth.service.ts:60-63, 573, 1129`); SHA-256 refresh token storage, rotation, and family-wide revocation on reuse (`auth.service.ts:1216-1232`).                                                       |
| **QR & Guest Token Isolation**              | 256-bit `randomBytes(32)` tokens; QR encrypted at rest (AES-256-GCM) & hashed for `SECURITY DEFINER` DB lookup; guest tokens stored as SHA-256 hash scoped by `sessionId` (`step10-guest-audit-fk.rls-spec.ts` proved cross-table `403`).                      |
| **Public Ordering Price & State Integrity** | `OrderItemRequestDto` rejects unknown/price fields (`forbidNonWhitelisted: true`); server reads DB menu/modifier prices, checks `inStock`/`isActive`/`outletId`, bounds quantity `[1, 50]`, enforces `Idempotency-Key`, and blocks `BILL_REQUESTED`/`SETTLED`. |
| **Razorpay Customer Webhook**               | Raw-body HMAC-SHA256 verification (`main.ts:17` `rawBody: true`, `timingSafeEqual` in `razorpay-client.service.ts:69-75`), fail-closed on missing webhook secret, atomic `webhook_events` replay deduplication (`payments.service.ts:927-1127`).               |
| **HTTP Hardening & Exception Hygiene**      | `helmet()`, CORS allowlist (`CORS_ORIGIN`), global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `trust proxy: 1`, `HttpExceptionFilter` redacts DB/Redis URLs and omits stack traces in HTTP responses.                 |
| **Media Upload Validation**                 | `MediaService` (`media.service.ts:66-146`) checks MIME + file size (`<= 5 MB`), decodes/validates real image headers via `sharp` (`jpeg`/`png`/`webp`), strips EXIF & re-encodes to `.webp`, and guards `path.resolve` against traversal.                      |
| **Frontend XSS Surface & Audit Trail**      | Zero `dangerouslySetInnerHTML` or `eval(` sinks in `apps/web/src`; `audit_logs` has zero `update`/`delete` paths in `apps/api/src`.                                                                                                                            |

---

## 4. Recommended Remediation Priority

1. **Immediate (Before Production / Step 12A):**
   - **F-01:** Remove/lock down `POST /sync/batch` `RECORD_PAYMENT` & `TRANSFER_TABLE` and remove `WAITER` access and `offlineStaffAuth` `pinHash` from `OfflineSyncModule`.
   - **F-11:** Fail closed (`503`) in `RazorpayClientService` whenever `NODE_ENV=production` and live keys are absent; ban `mockCheckoutHint` in production.
   - **F-02 & F-03:** Enforce per-outlet `Membership` verification on `x-outlet-id` in `JwtAuthGuard` and on `PATCH /outlets/:id` for non-Owner roles.
   - **F-06:** Wire `ManagerApprovalService.enforceDiscountLimit` into `BillingService` and enforce Manager PIN / role limits on voids and refunds.
   - **F-12 & F-13:** Add row locks (`SELECT ... FOR UPDATE`) + refund `Idempotency-Key` in `PaymentsService`; replace inline split/manager-approve body types with `class-validator` DTOs and validate full item-quantity coverage in `SplitBillService.itemSplitBill`.
   - **F-15:** Revoke staff `Session`/`RefreshToken` rows in `updateStaff` on deactivation/role change and enforce live membership active/role check in `JwtAuthGuard`.
2. **Short-Term Hardening (Step 12B):**
   - **F-05, F-07, F-08:** Add `@RequirePermissions` across all remaining controllers, align `WAITER`/`CASHIER` permissions on billing generation & `PREPARING` overrides.
   - **F-04, F-09, F-14, F-16:** Move `ManagerApprovalService` & `ReportsService` lookups inside `runInTenantTx`, add per-session join-code lockout & `/auth/manager-approve` PIN lockout/throttling, and deduplicate subscription webhooks via `webhook_events`.
3. **Defense-in-Depth (Step 12C):**
   - **F-10, F-17, F-18, F-19, F-20:** Scope customer Razorpay verify by `billId`, harden `localStorage` + `Content-Security-Policy`, block peer `MANAGER` modification, require `SUPER_ADMIN_SETUP_TOKEN` in production, validate distinct secrets in `env.validation.ts`, and lock `KitchenGateway` CORS to `CORS_ORIGIN`.
