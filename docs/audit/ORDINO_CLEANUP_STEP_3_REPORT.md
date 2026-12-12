# ORDINO Cleanup — Step 3: Decouple Cash Drawer from Core Cash Payments Report

**Date:** 2026-12-10
**Basis:** [ORDINO_PRD_ALIGNMENT_AUDIT.md](./ORDINO_PRD_ALIGNMENT_AUDIT.md), [ORDINO_CLEANUP_STEP_1_REPORT.md](./ORDINO_CLEANUP_STEP_1_REPORT.md), and [ORDINO_CLEANUP_STEP_2_REPORT.md](./ORDINO_CLEANUP_STEP_2_REPORT.md)
**Scope:** Runtime decoupling of Cash Drawer shift-management (`CashDrawerSession` / `CashMovement`) from core Cash payment recording, settlement, and reports. Zero database models, migrations, RLS policies, Billing/Customers/Coupons/Razorpay features, or frontend routes were removed or altered.

---

## 1. Original Dependency Chain Traced

Before editing, all references across `apps/api/src`, `apps/api/test`, `packages`, and `scripts` were traced:

1. **Cash Payment Gate & Ledger Coupling (`apps/api/src/modules/payments/payments.service.ts`):**
   - **`recordManualPayment` (`lines 559–591`):** Whenever `dto.method === PaymentMethod.CASH`, queried `tx.cashDrawerSession.findFirst({ where: { tenantId, outletId, status: OPEN } })`. If no drawer session was open, threw `ConflictException(ErrorCode.NO_ACTIVE_DRAWER_SESSION)` blocking all Cash payments; otherwise wrote `drawerSessionId: activeDrawer.id` on `PaymentAttempt`.
   - **`applyPaymentSuccessTx` (`lines 239–287`):** When settling a `CASH` `PaymentAttempt` that had `drawerSessionId`, queried `tx.membership` / `tx.cashDrawerSession.findUnique` and executed `tx.cashMovement.upsert({ movementType: CashMovementType.SALE })`.
   - `PaymentsModule` did **not** import `DrawerModule` (the coupling lived in direct Prisma calls inside `PaymentsService`).
2. **`BillingService` (`apps/api/src/modules/billing/billing.service.ts`):**
   - Verified **0 references** to `DrawerModule`, `CashDrawerSession`, `CashMovement`, or `drawerSessionId`. `getRevenueSummary()` computes `todayCash`, `todayUpiManual`, `todayRazorpay`, and `todayCard` directly from `tx.paymentAttempt` (`SUCCEEDED`).
3. **`ReportsService` (`apps/api/src/modules/reports/reports.service.ts`):**
   - Core reports (`getOwnerOverview`, `getSalesReport`, `getItemPerformanceReport`, `getHourlyReport`, `getGstTaxReport`, `getDiscountsRefundsReport`, `exportReport`) compute all `CASH` / `UPI` / `CARD` totals directly from `tx.paymentAttempt` with **0 drawer dependency**.
   - Only `getCashDrawerReport` (`GET /reports/cash-drawer`, `lines 795–895`) queried `tx.cashDrawerSession.findMany({ include: { movements: true } })` unconditionally and derived `cashSalesPaise` exclusively from `CashMovementType.SALE` drawer movements instead of `PaymentAttempt`.
4. **Tests Encoding the Old Coupling (`apps/api/test/drawer.service.spec.ts`):**
   - Tests #4, #5, and #6 specifically asserted that `PaymentsService.recordManualPayment` rejected `CASH` without an open drawer (`ConflictException`) and automatically wrote `CashMovement(SALE)` into an open drawer.

---

## 2. Exact Changes Made

| File Path                                                                                                    | Exact Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [apps/api/src/modules/payments/payments.service.ts](../../apps/api/src/modules/payments/payments.service.ts) | Removed `PrismaCashDrawerStatus` & `PrismaCashMovementType` imports; removed `tx.cashDrawerSession.findFirst` & `ConflictException(NO_ACTIVE_DRAWER_SESSION)` gate in `recordManualPayment`; set `drawerSessionId: null` on manual `PaymentAttempt.create`; removed `tx.cashMovement.upsert` & `tx.cashDrawerSession.findUnique` coupling from `applyPaymentSuccessTx`. Preserved all `PaymentAttempt`, `PaymentAllocation`, `Bill` status, `CustomersService` loyalty/coupon hooks, `DiningSession` settlement, `RestaurantTable` release, `OutboxEvent`, and `AuditLog` logic intact. |
| [apps/api/src/modules/reports/reports.service.ts](../../apps/api/src/modules/reports/reports.service.ts)     | Updated `getCashDrawerReport` (`lines 813–891`) to guard `tx.cashDrawerSession?.findMany` cleanly and compute `cashSalesPaise` directly from `tx.paymentAttempt` (`PaymentMethod.CASH`, alongside `UPI` and `CARD`), falling back to `movementCashSalesPaise` only if no `CASH` `PaymentAttempt` rows exist.                                                                                                                                                                                                                                                                            |
| [apps/api/test/payments.service.spec.ts](../../apps/api/test/payments.service.spec.ts)                       | Added regression test verifying full `CASH` settlement without any `CashDrawerSession` or `CashMovement` writes (`drawerSessionId: null`, `bill.status = PAID`, `session.status = SETTLED`, `table.status = AVAILABLE`, `AuditLog` `PAYMENT_ALLOCATED_SUCCEEDED`, `OutboxEvent` `session.updated` & `payment.succeeded`).                                                                                                                                                                                                                                                               |
| [apps/api/test/reports.service.spec.ts](../../apps/api/test/reports.service.spec.ts)                         | Added Test #15 verifying `getOwnerOverview`, `getSalesReport`, and `getCashDrawerReport` retain accurate `CASH`, `UPI`, and `CARD` payment-method totals when `drawerSessions = []`.                                                                                                                                                                                                                                                                                                                                                                                                    |
| [apps/api/test/drawer.service.spec.ts](../../apps/api/test/drawer.service.spec.ts)                           | Updated Tests #4, #5, and #6 (`lines 446–572`) to match decoupled behavior: `CASH` payment succeeds with `drawerSessionId: null` both without and with an open drawer, writes zero `CashMovement` rows, and replays idempotently without duplicating payment attempts or drawer movements.                                                                                                                                                                                                                                                                                              |

---

## 3. Tests Added / Updated & Verification Results

All checks below ran **after final edits**:

| Check                     | Command                                                    | Exit Code | Result Summary                                                                                                                                                                     |
| ------------------------- | ---------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API Typecheck             | `pnpm --filter @autonex/api typecheck`                     | `0`       | Passed (`tsc -p tsconfig.json --noEmit`, 0 errors)                                                                                                                                 |
| API Lint                  | `pnpm --filter @autonex/api lint`                          | `0`       | Passed with 0 errors (`eslint "src/**/*.ts" "test/**/*.ts"`; 0 warnings in modified files)                                                                                         |
| Prettier Formatting       | `pnpm exec prettier --check` on all 5 modified `.ts` files | `0`       | All matched files pass Prettier formatting                                                                                                                                         |
| Full API Jest Suite       | `pnpm --filter @autonex/api test`                          | `0`       | **38 passed, 38 total suites; 302 passed, 302 total tests** (including `payments.service.spec.ts`, `reports.service.spec.ts`, `billing.service.spec.ts`, `drawer.service.spec.ts`) |
| Live PostgreSQL RLS Suite | `pnpm --filter @autonex/api test:rls`                      | `0`       | **1 passed, 1 total suite; 9 passed, 9 total tests** (`test/rls-integration.rls-spec.ts`)                                                                                          |
| Workspace Typecheck       | `pnpm typecheck`                                           | `0`       | Verified all workspace packages (`16 successful, 16 total`)                                                                                                                        |

---

## 4. Remaining Drawer Dependencies (Left Intact by Step 3 Scope)

1. **Standalone `DrawerModule` & UI:**
   - `apps/api/src/modules/drawer/` (`drawer.controller.ts`, `drawer.service.ts`, `z-report-pdf.service.ts`, `drawer.module.ts`, `dto/drawer.dto.ts`)
   - `apps/web/src/app/dashboard/drawer/page.tsx` & `DashboardShell` `Cash Drawer` sidebar link
2. **Legacy Shift Report Endpoint (`GET /reports/cash-drawer`):**
   - `ReportsController.getCashDrawerReport` -> `ReportsService.getCashDrawerReport` still reads `tx.cashDrawerSession` for optional shift float/addition/expense fields (though guarded via `tx.cashDrawerSession?.findMany` and `cashSalesPaise` is now sourced from `PaymentAttempt`).
   - `apps/web/src/app/dashboard/reports/page.tsx` still renders the `Payment & Cash Drawer` tab.
3. **Database Schema & RLS Metadata (untouched per Step 3 rules):**
   - `prisma/schema.prisma`: Models `CashDrawerSession`, `CashMovement`, `ZReport`, and nullable `PaymentAttempt.drawerSessionId` foreign key.
   - `packages/database/src/tenant-guard.ts`: `TENANT_SCOPED_MODELS` entries (`CashDrawerSession`, `CashMovement`, `ZReport`).
   - `prisma/rls-policies.sql`: RLS policies on `cash_drawer_sessions`, `cash_movements`, `z_reports`.
   - Shared types/enums: `packages/shared/src/drawer.ts`, `CashDrawerStatus`/`CashMovementType` in `packages/shared` & `packages/types`, `CashDrawerReconciliationReportDto`.
4. **Hardware Drawer Solenoid Kick (Independent of `DrawerModule`):**
   - `PrintersService.kickCashDrawer` (`apps/api/src/modules/printers/printers.service.ts`) emits ESC/POS pulse audit logs only and does not depend on `CashDrawerSession`.
5. **Legacy Scripts:**
   - `scripts/backup-db.*`, `scripts/clean-fake-payment-data.cjs`, `scripts/verify-demo-payment-cleanup.cjs`, `scripts/verify-owner-analytics.cjs`, `scripts/verify-phase4-security-financial.cjs`, `scripts/verify-phase5-qr-kds-device.cjs`.

---

## 5. Verdict: Can `DrawerModule` Now Be Safely Removed in a Later Step?

**Yes.** Core cash payment collection (`PaymentsService.recordManualPayment`), multi-tender settlement (`Cash` / `UPI` / `Card` / `Razorpay`), bill generation (`BillingService`), dining session closure & table reset, and core daily sales & tax reports (`getOwnerOverview`, `getSalesReport`, `BillingService.getRevenueSummary`) now have **zero runtime dependency** on `DrawerModule`, `CashDrawerSession`, or `CashMovement`.

In the later backend/schema cleanup step, `DrawerModule` can be safely deleted by removing:

1. `DrawerModule` from `AppModule` and `apps/api/src/modules/drawer/` (plus `apps/web/src/app/dashboard/drawer/` & sidebar link),
2. `GET /reports/cash-drawer` (`getCashDrawerReport` and the `Payment & Cash Drawer` tab on `/dashboard/reports`), and
3. The nullable `PaymentAttempt.drawerSessionId` relation plus `CashDrawerSession`, `CashMovement`, and `ZReport` from `prisma/schema.prisma`, `tenant-guard.ts`, and `rls-policies.sql` via a forward-only Prisma migration.

---

_Step 3 complete. Stopped before Step 4 as instructed._
