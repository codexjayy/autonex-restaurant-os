# ORDINO — Step 10: Complete Missing V1 PRD Features Report

**Date:** 2026-12-10  
**Scope:** Complete the four remaining V1 PRD features identified in `docs/audit/ORDINO_PRD_ALIGNMENT_AUDIT.md` and `docs/audit/ORDINO_STEP_9G_BILLING_SPLIT_SELECTION_REPORT.md` without introducing V1.1/V2 scope, mock data, or destructive database changes.

---

## Executive Verdict

| Task       | Description                                | Verdict  | Key Verification Evidence                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | ------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Task 1** | Owner Daily Sales Report                   | **PASS** | `ReportsService` partial-payment fix (`PARTIALLY_PAID` bills with `paidAt: null` matched by `updatedAt`), live Today's Daily Sales & Payments + Top 5 Dishes widgets on `/dashboard` and `/dashboard/reports`, 18/18 reports Jest tests, 4/4 `daily-sales-helpers.test.ts` unit tests, live Playwright E2E `PASS`                                                                                                                            |
| **Task 2** | Kitchen Stock Toggle                       | **PASS** | `MenusController` RBAC (`OWNER`/`MANAGER`/`KITCHEN` + `MENU_WRITE` on stock toggle; `OWNER`/`MANAGER` only on create/edit/delete), KDS header `Stock` shortcut (`kds-stock-link`), explicit `Available` / `Out of Stock` toggle pill, outlet-isolation fix in `MenusService.getFullMenu`, live Playwright E2E `PASS`                                                                                                                         |
| **Task 3** | Role-Based Login Redirect                  | **PASS** | `role-routing.ts` mapping (`OWNER`/`MANAGER`/`CASHIER` -> `/dashboard`, `KITCHEN` -> `/dashboard/kds`, `WAITER` -> `/dashboard/floor`), safe return URL validation preventing open redirects/loops/unauthorized routes, `/dashboard` role-landing guard, 3/3 `role-routing.test.ts` unit tests, live Playwright E2E `PASS`                                                                                                                   |
| **Task 4** | Guest QR Request Bill & Checkout Audit Fix | **PASS** | Forward-only migration `20261210161000_step10_nullable_audit_actor_user_id` (`audit_logs.actor_user_id DROP NOT NULL`), nullable `AuditLog.actorUserId` for guest/webhook actors with `guestId`/`guestName`/`actorType` metadata in `afterJson`, live PostgreSQL FK + RLS test `step10-guest-audit-fk.rls-spec.ts` (`3/3` suites, `16/16` tests), live HTTP E2E `POST /public/qr/:token/request-bill` + `POST /public/qr/:token/bill` `PASS` |

---

## Detailed Task Breakdown

### Task 1 — Owner Daily Sales Report (**PASS**)

**What was fixed & implemented:**

1. **Backend Partial-Payment Bug Fix (`apps/api/src/modules/reports/reports.service.ts`):**
   - Previously, `getOwnerOverview`, `getSalesReport`, and `getItemPerformanceReport` queried `status: { in: ['PAID', 'PARTIALLY_PAID'] }` combined with `paidAt: { gte, lte }`. Because `PARTIALLY_PAID` bills have `paidAt = NULL` until fully settled, partial payments were silently excluded from daily sales totals, order counts, pending balances, and item sales.
   - Updated all three queries to match `OR: [{ status: PAID, paidAt: range }, { status: PARTIALLY_PAID, updatedAt: range }]`, while keeping `PaymentAttempt` payment-method aggregation (`CASH`, `UPI_MANUAL` + `UPI_GATEWAY`, `CARD`) strictly scoped by `tenantId`, optional `outletId`, `status: SUCCEEDED`, and `completedAt` inside `runInTenantTx`.
2. **Frontend Daily Sales Summary (`apps/web/src/app/dashboard/page.tsx`, `apps/web/src/app/dashboard/reports/page.tsx`, `apps/web/src/features/reports/lib/daily-sales-helpers.ts`):**
   - Added real database-backed **Today's Daily Sales & Payments** and **Top 5 Dishes Today** cards to the Owner dashboard (`/dashboard`), refreshing on outlet switch (`onOutletChanged`) and displaying empty-day and partial-payment pending states honestly with zero mock data.
   - Enhanced `/dashboard/reports` Executive Overview tab with a **Top 5 Dishes by Quantity Sold** card, partial-payment pending balance row, and `DashboardShell` `onOutletChanged` synchronization.

**Tests & Verification:**

- `apps/api/test/reports.service.spec.ts`: **18/18 passed** (including new Test 17 for `PARTIALLY_PAID` bills with `paidAt: null` and Test 18 for empty days).
- `apps/web/src/features/reports/lib/daily-sales-helpers.test.ts`: **4/4 passed**.
- `apps/web/e2e/step10-v1-features.spec.ts` (Test 1): **PASS** against live PostgreSQL (`GET /reports/overview?preset=today` = `200`, `GET /reports/items?preset=today` = `200`, real cards rendered on `/dashboard` and `/dashboard/reports`).

---

### Task 2 — Kitchen Stock Toggle (**PASS**)

**What was verified, enhanced & fixed:**

1. **RBAC & Existing Backend Contract (`apps/api/src/modules/menus/menus.controller.ts`, `packages/permissions/src/index.ts`):**
   - Confirmed `StaffRole.KITCHEN` holds `Permissions.MENU_READ` and `Permissions.MENU_WRITE`.
   - Confirmed `PATCH /menus/items/:id/stock` and `PATCH /menus/modifier-options/:id/stock` allow `@Roles(OWNER, MANAGER, KITCHEN) @RequirePermissions(MENU_WRITE)`, while menu create/edit/delete endpoints remain strictly `@Roles(OWNER, MANAGER)`.
2. **Multi-Outlet Isolation Bug Fix Found During Live E2E (`apps/api/src/modules/menus/menus.service.ts`):**
   - Live Playwright E2E discovered that `MenusService.getFullMenu` filtered `category` by `outletId: ctx.outletId` but did not filter nested `menuItems` by `outletId: ctx.outletId`, causing an item from another outlet to appear in the table and return `404` when toggled.
   - Added `where: { outletId: ctx.outletId }` on the nested `menuItems` include in `getFullMenu`, eliminating the cross-outlet leak and making stock toggles 100% outlet-consistent.
3. **Kitchen UI Accessibility (`apps/web/src/features/kds/components/kds-header.tsx`, `apps/web/src/features/menu/components/menu-item-table.tsx`):**
   - Added a single `Stock` quick-link (`data-testid="kds-stock-link"`) in the KDS header navigating directly to `/dashboard/menu`, where `KITCHEN` users see stock toggles without Edit/Delete controls.
   - Updated the toggle label in `menu-item-table.tsx` to explicitly display **`Available`** / **`Out of Stock`**.

**Tests & Verification:**

- `apps/api/test/menus.service.spec.ts`: **PASS**.
- `apps/web/e2e/step10-v1-features.spec.ts` (Test 2): **PASS** (verified 1 KDS Stock link -> `/dashboard/menu` -> clicked `Available` toggle -> `PATCH /menus/items/:id/stock` returned `200` -> UI updated to `Out of Stock` -> restored back to `Available` with `200`).

---

### Task 3 — Role-Based Login Redirect (**PASS**)

**What was implemented:**

1. **Centralized Role Routing (`apps/web/src/lib/role-routing.ts`):**
   - `OWNER`, `MANAGER`, `CASHIER` -> `/dashboard`
   - `KITCHEN` -> `/dashboard/kds`
   - `WAITER` -> `/dashboard/floor`
   - `SUPER_ADMIN` -> `/super-admin`
   - `resolvePostLoginRedirect(role, rawReturnUrl)` preserves safe internal return URLs (`?next=`, `?returnUrl=`, `?redirect=`) when authorized for the user's role, and rejects external URLs (`https://...`, `//...`), auth redirect loops (`/login`, `/register`, `/forgot-password`, `/reset-password`), and unauthorized role routes (e.g., `CASHIER` attempting `/dashboard/reports`, `KITCHEN` attempting `/dashboard/billing`).
2. **Login & Dashboard Wiring (`apps/web/src/app/login/page.tsx`, `apps/web/src/app/dashboard/page.tsx`):**
   - Wired both password login and staff PIN login in `/login` to `resolvePostLoginRedirect(...)`.
   - Added a role-landing guard in `/dashboard/page.tsx` so `KITCHEN` or `WAITER` navigating directly to `/dashboard` are redirected to `/dashboard/kds` or `/dashboard/floor` without loops.

**Tests & Verification:**

- `apps/web/src/lib/role-routing.test.ts`: **3/3 passed**.
- `apps/web/e2e/step10-v1-features.spec.ts` (Test 1): **PASS** (unsafe `?next=https://evil.example/phish` ignored -> `/dashboard`; safe `?next=/dashboard/reports` preserved -> `/dashboard/reports`).

---

### Task 4 — Guest QR Request Bill & Checkout Audit Fix (**PASS**)

**Root Cause Confirmed:**

- `AuditLog.actorUserId` was non-nullable with a `Restrict` foreign key to `users(id)`.
- `BillingService.generateOrGetCustomerBill`, `SessionsService.lockSessionForCheckoutCustomer`, and `PaymentsService` guest/webhook paths passed non-`User` UUIDs (`guest.id` or `tenantId`) into `AuditLog.actorUserId`, causing live PostgreSQL FK violations (`23503`) on `POST /public/qr/:token/request-bill` and `POST /public/qr/:token/bill`.

**Fix Applied:**

1. **Forward-Only Migration (`prisma/migrations/20261210161000_step10_nullable_audit_actor_user_id/migration.sql`):**
   - `ALTER TABLE "audit_logs" ALTER COLUMN "actor_user_id" DROP NOT NULL;`
   - Preserves the `FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT` constraint for all authenticated staff audit rows while allowing `NULL` for unauthenticated guest/webhook actors.
   - Updated `prisma/schema.prisma`, regenerated Prisma Client v6.19.3, and updated `BillAuditEntryDto.actorUserId: string | null` in `@autonex/shared`.
2. **Guest & Webhook Audit Identity Strategy (`billing.service.ts`, `sessions.service.ts`, `payments.service.ts`):**
   - Set `actorUserId: null` for `actorRole: 'GUEST'` and `actorRole: 'WEBHOOK'` audit records, while persisting full guest traceability (`guestId`, `guestName: guest.displayLabel`, `actorType: 'CUSTOMER_QR'`) inside `afterJson`.

**Tests & Verification:**

- **Live PostgreSQL RLS & FK Integration Test (`apps/api/test/step10-guest-audit-fk.rls-spec.ts`):**
  - Proves `SessionsService.lockSessionForCheckoutCustomer` and `BillingService.generateOrGetCustomerBill` succeed against real PostgreSQL with `audit_logs.actor_user_id = NULL`, `actor_role = 'GUEST'`, and `after_json->>'guestId' = guest.id`.
  - Proves cross-table isolation: Table B guest token is rejected (`403`) when attempting to access Table A's bill or session.
  - Result: `pnpm --filter @autonex/api test:rls` -> **3/3 suites, 16/16 tests PASSED**.
- **Live HTTP E2E (`apps/web/e2e/step10-v1-features.spec.ts`, Test 3):**
  - Proves full live flow: guest QR join -> guest order placement -> `POST /public/qr/:token/request-bill` (`200/201`) -> `POST /public/qr/:token/bill` (`200/201`, real `billId` + `totalPaise > 0`) -> Cash settlement cleanup (`200/201`).

---

## Full Verification Matrix

| Check                                                  | Command                                                                                                                                                                              | Result                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| API Jest (Full Suite)                                  | `pnpm --filter @autonex/api test`                                                                                                                                                    | **PASS** — 30/30 suites, 221/221 tests |
| API Targeted Regression (after `menus.service.ts` fix) | `pnpm --filter @autonex/api test -- test/menus.service.spec.ts test/reports.service.spec.ts test/billing.service.spec.ts`                                                            | **PASS** — 3/3 suites, 36/36 tests     |
| Live PostgreSQL RLS & Audit FK                         | `pnpm --filter @autonex/api test:rls`                                                                                                                                                | **PASS** — 3/3 suites, 16/16 tests     |
| Web Unit Tests (Routing, Daily Sales, Billing)         | `pnpm exec tsx --test apps/web/src/lib/role-routing.test.ts apps/web/src/features/reports/lib/daily-sales-helpers.test.ts apps/web/src/features/billing/lib/billing-helpers.test.ts` | **PASS** — 18/18 tests                 |
| API Typecheck & Lint                                   | `pnpm --filter @autonex/api typecheck && pnpm --filter @autonex/api lint`                                                                                                            | **PASS** — 0 errors                    |
| Web Typecheck & Lint                                   | `pnpm --filter @autonex/web typecheck && pnpm --filter @autonex/web lint`                                                                                                            | **PASS** — 0 errors                    |
| Live Playwright E2E — Step 10 (Tasks 1–4)              | `PLAYWRIGHT_BASE_URL=http://localhost:3000 pnpm --filter @autonex/web exec playwright test e2e/step10-v1-features.spec.ts`                                                           | **PASS** — 3/3 tests (13.6s)           |
| Live Playwright E2E — Billing Regression               | `PLAYWRIGHT_BASE_URL=http://localhost:3000 pnpm --filter @autonex/web exec playwright test e2e/billing-live.spec.ts`                                                                 | **PASS** — 1/1 test (10.3s)            |

---

## Remaining Gaps / Notes

1. **Multi-Role Live Browser Login E2E (`KITCHEN` / `WAITER` accounts):** The seeded dev database test run verified `OWNER` live browser redirect and return-URL safety in Playwright, while `KITCHEN` (`-> /dashboard/kds`), `WAITER` (`-> /dashboard/floor`), and `CASHIER` (`-> /dashboard`) routing rules are verified by unit tests (`role-routing.test.ts`). Adding dedicated seeded `KITCHEN`/`WAITER` credentials to Playwright fixtures can extend live browser login coverage further if desired.
2. **Fresh-DB Migration Verification:** Migration `20261210161000_step10_nullable_audit_actor_user_id` is applied to the development database (`autonex`) and is a single idempotent-safe `ALTER TABLE ... DROP NOT NULL` statement.
3. **Production Build:** Per constraint, `next build` was not executed while the Next.js dev server was running; `tsc --noEmit` and `eslint` passed with 0 errors.
