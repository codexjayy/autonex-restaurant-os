# ORDINO Cleanup — Step 4: Cash Drawer Decoupling & Permission Hardening Report

**Date:** 2026-12-10
**Basis:** [ORDINO_PRD_ALIGNMENT_AUDIT.md](./ORDINO_PRD_ALIGNMENT_AUDIT.md), [ORDINO_CLEANUP_STEP_1_REPORT.md](./ORDINO_CLEANUP_STEP_1_REPORT.md), [ORDINO_CLEANUP_STEP_2_REPORT.md](./ORDINO_CLEANUP_STEP_2_REPORT.md), and [ORDINO_CLEANUP_STEP_3_NAVIGATION_REPORT.md](./ORDINO_CLEANUP_STEP_3_NAVIGATION_REPORT.md)
**Scope:** Backend Step 4 — Full runtime decoupling of Cash Drawer session management from V1 Cash payment workflows and reports, plus explicit `@RequirePermissions(...)` enforcement on Payment, Report, and privileged Billing endpoints. Zero Prisma models, migrations, `CustomersModule`, coupons, Razorpay, or frontend routes were removed or altered.

_(Note: Core service edits started during the earlier [ORDINO_CLEANUP_STEP_3_REPORT.md](./ORDINO_CLEANUP_STEP_3_REPORT.md) pass were verified and completed here with permission-decorator enforcement, runtime drawer-access traps in payment tests, and full test/RLS verification.)_

---

## 1. Dependency Chain Traced

1. **`PaymentsService` (`apps/api/src/modules/payments/payments.service.ts`):**
   - Previously queried `tx.cashDrawerSession.findFirst` inside `recordManualPayment` and threw `ConflictException(ErrorCode.NO_ACTIVE_DRAWER_SESSION)` when no open drawer shift existed.
   - Previously wrote `drawerSessionId` on `PaymentAttempt.create` and `tx.cashMovement.upsert` (`CashMovementType.SALE`) inside `applyPaymentSuccessTx`.
   - `PaymentsModule` does not import `DrawerModule`.
2. **`BillingService` (`apps/api/src/modules/billing/billing.service.ts`):**
   - Verified 0 references to `DrawerModule`, `CashDrawerSession`, `CashMovement`, or `drawerSessionId`. `getRevenueSummary()` computes `todayCash`, `todayUpiManual`, `todayRazorpay`, and `todayCard` directly from `tx.paymentAttempt`.
3. **`OrderingController` / `CounterTakeawayService`:**
   - Verified 0 references to `CashDrawerSession` or `CashMovement`.
4. **`ReportsService` (`apps/api/src/modules/reports/reports.service.ts`):**
   - `getOwnerOverview`, `getSalesReport`, `getItemPerformanceReport`, `getHourlyReport`, `getGstTaxReport`, `getDiscountsRefundsReport`, and `exportReport` read `tx.paymentAttempt` (`SUCCEEDED`) directly.
   - Only `getCashDrawerReport` (`GET /reports/cash-drawer`) previously derived `cashSalesPaise` exclusively from `CashDrawerSession.movements` (`CashMovementType.SALE`) and required `tx.cashDrawerSession.findMany` unconditionally.
5. **Guards & Permissions (`PaymentsController`, `ReportsController`, `BillingController`):**
   - Traced `PermissionsGuard` (`apps/api/src/common/guards/permissions.guard.ts`): when `@RequirePermissions(...)` is omitted, `PermissionsGuard` allows requests through relying solely on `@Roles(...)`.
   - `PaymentsController` (5 routes), `ReportsController` (8 routes), and `BillingController` (11 routes) previously omitted `@RequirePermissions(...)`, despite `Permissions.PAYMENT_MANAGE`, `Permissions.REPORTS_READ`, `Permissions.REPORTS_EXPORT`, and `Permissions.BILLING_MANAGE` existing in `packages/permissions/src/index.ts`.
   - Note on `BillingController`: `WAITER` holds `@Roles` access on bill read/generation/PDF routes (`listOutletBills`, `getBill`, `getBillBySession`, `generateOrRefreshBill`, `downloadReceiptPdf`) while lacking `BILLING_MANAGE` in `SYSTEM_ROLE_PERMISSIONS[WAITER]`, so `@RequirePermissions(Permissions.BILLING_MANAGE)` was applied specifically to `OWNER/MANAGER/CASHIER`-only endpoints (`getBillingAnalytics`, `getBillAuditLogs`, `applyAuditedDiscount`, `voidBill`, `equalSplitBill`, `itemSplitBill`).

---

## 2. Exact Changes Applied (Across Runtime Decoupling & Step 4 Hardening)

| File Path                                                                                                          | Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [apps/api/src/modules/payments/payments.service.ts](../../apps/api/src/modules/payments/payments.service.ts)       | Removed `PrismaCashDrawerStatus` & `PrismaCashMovementType` imports; removed `tx.cashDrawerSession.findFirst` & `NO_ACTIVE_DRAWER_SESSION` exception from `recordManualPayment`; set `drawerSessionId: null` on manual `PaymentAttempt.create`; removed `tx.cashMovement.upsert` & `tx.cashDrawerSession.findUnique` coupling from `applyPaymentSuccessTx`. Preserved `PaymentAttempt`, `PaymentAllocation`, `Bill` status, `CustomersService` loyalty/coupon calls, `DiningSession` settlement, `RestaurantTable` release, `OutboxEvent`, `AuditLog`, Razorpay, and refunds intact. |
| [apps/api/src/modules/reports/reports.service.ts](../../apps/api/src/modules/reports/reports.service.ts)           | Guarded `tx.cashDrawerSession?.findMany` safely in `getCashDrawerReport` and computed `cashSalesPaise` directly from `tx.paymentAttempt` (`PaymentMethod.CASH`), falling back to `movementCashSalesPaise` only if no `CASH` payment attempts exist. Preserved `UPI` & `CARD` totals from `PaymentAttempt`.                                                                                                                                                                                                                                                                           |
| [apps/api/src/modules/payments/payments.controller.ts](../../apps/api/src/modules/payments/payments.controller.ts) | Added `@RequirePermissions(Permissions.PAYMENT_MANAGE)` to all 5 payment routes (`recordManualPayment`, `createRazorpayOrder`, `verifyRazorpayPayment`, `issueRefund`, `runManualReconcile`).                                                                                                                                                                                                                                                                                                                                                                                        |
| [apps/api/src/modules/reports/reports.controller.ts](../../apps/api/src/modules/reports/reports.controller.ts)     | Added `@RequirePermissions(Permissions.REPORTS_READ)` to all 7 report read routes and `@RequirePermissions(Permissions.REPORTS_EXPORT)` to `exportReport`.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [apps/api/src/modules/billing/billing.controller.ts](../../apps/api/src/modules/billing/billing.controller.ts)     | Added `@RequirePermissions(Permissions.BILLING_MANAGE)` to privileged `OWNER/MANAGER/CASHIER` billing routes (`getBillingAnalytics`, `getBillAuditLogs`, `applyAuditedDiscount`, `voidBill`, `equalSplitBill`, `itemSplitBill`) while preserving legitimate `WAITER` bill view/generation routes.                                                                                                                                                                                                                                                                                    |
| [apps/api/test/payments.service.spec.ts](../../apps/api/test/payments.service.spec.ts)                             | Added `cashDrawerSession.findFirst/findUnique` and `cashMovement.upsert` runtime error traps into `createPaymentsHarness` proving `PaymentsService` never touches drawer tables; added regression tests for full `CASH` settlement without drawer sessions, mixed `CASH` + `UPI_MANUAL` + `CARD` settlement with outlet isolation (`NotFoundException`), and `RolesGuard` + `PermissionsGuard` enforcement across `PaymentsController`, `ReportsController`, and `BillingController`.                                                                                                |
| [apps/api/test/reports.service.spec.ts](../../apps/api/test/reports.service.spec.ts)                               | Added Test #15 verifying `getOwnerOverview`, `getSalesReport`, and `getCashDrawerReport` compute accurate `CASH`, `UPI`, and `CARD` totals with `drawerSessions = []`.                                                                                                                                                                                                                                                                                                                                                                                                               |
| [apps/api/test/drawer.service.spec.ts](../../apps/api/test/drawer.service.spec.ts)                                 | Updated Tests #4, #5, and #6 (`lines 446–572`) to assert decoupled manual `CASH` payment, `drawerSessionId: null`, zero `CashMovement` creation, and idempotent retry behavior.                                                                                                                                                                                                                                                                                                                                                                                                      |

---

## 3. Verification Results (Run After Final Edits)

| Check                     | Command                                                    | Exit Code | Result Summary                                                                                                      |
| ------------------------- | ---------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------- |
| API Typecheck             | `pnpm --filter @autonex/api typecheck`                     | `0`       | Passed (`0` errors)                                                                                                 |
| Workspace Typecheck       | `pnpm typecheck`                                           | `0`       | `16 successful, 16 total` packages/tasks                                                                            |
| API Lint                  | `pnpm --filter @autonex/api lint`                          | `0`       | Passed (`0` errors; 311 pre-existing `no-explicit-any` warnings in untouched files, `0` warnings in modified files) |
| Prettier Formatting       | `pnpm exec prettier --check` on all 8 modified `.ts` files | `0`       | All matched files pass Prettier formatting                                                                          |
| Full API Jest Suite       | `pnpm --filter @autonex/api test`                          | `0`       | **38 passed, 38 total suites; 304 passed, 304 total tests** (`payments.service.spec.ts` `8/8 passed`)               |
| Live PostgreSQL RLS Suite | `pnpm --filter @autonex/api test:rls`                      | `0`       | **1 passed, 1 total suite; 9 passed, 9 total tests**                                                                |

---

## 4. Remaining Drawer Dependencies & Removal Verdict

### Remaining Dependencies (Intentionally Preserved in Step 4)

1. **`DrawerModule` (`apps/api/src/modules/drawer/*`)** & unlinked page **`apps/web/src/app/dashboard/drawer/page.tsx`**.
2. **`ReportsController.getCashDrawerReport` (`GET /reports/cash-drawer`)** & `Payment & Cash Drawer` tab in `apps/web/src/app/dashboard/reports/page.tsx` (now reads `cashSalesPaise` from `PaymentAttempt` and guards `tx.cashDrawerSession?.findMany`).
3. **Prisma Schema & RLS (`prisma/schema.prisma`, `packages/database/src/tenant-guard.ts`, `prisma/rls-policies.sql`):** Models `CashDrawerSession`, `CashMovement`, `ZReport`, nullable `PaymentAttempt.drawerSessionId` FK, and RLS policies on `cash_drawer_sessions`, `cash_movements`, `z_reports`.
4. **Shared Contracts & Hardware Pulse:** `packages/shared/src/drawer.ts`, `CashDrawerStatus`/`CashMovementType` types/permissions, and `PrintersService.kickCashDrawer` (solenoid pulse logging only).
5. **Legacy Scripts:** `scripts/backup-db.*`, `scripts/clean-fake-payment-data.cjs`, `scripts/verify-demo-payment-cleanup.cjs`, `scripts/verify-owner-analytics.cjs`, `scripts/verify-phase4-security-financial.cjs`, `scripts/verify-phase5-qr-kds-device.cjs`.

### Can `DrawerModule` Safely Be Removed in a Later Step?

**Yes.** All V1 Cash, UPI, Card, Razorpay, bill generation, session settlement, table release, and core sales/GST report flows are completely independent of `DrawerModule`, `CashDrawerSession`, and `CashMovement`, protected by tenant isolation, RLS, `@Roles`, and `@RequirePermissions`. A later cleanup step only needs to retire `DrawerModule` (plus `apps/web/src/app/dashboard/drawer/page.tsx`), remove `GET /reports/cash-drawer` (and its tab in `/dashboard/reports`), and drop `PaymentAttempt.drawerSessionId` plus `CashDrawerSession`/`CashMovement`/`ZReport` via a forward-only Prisma migration.

---

_Step 4 complete. Stopped before any further cleanup step or Git commit._
