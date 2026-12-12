# ORDINO — Cleanup Step 7: Cash Drawer Backend Decoupling & Removal Report

**Date:** 2026-12-10
**Scope:** Cleanup Step 7 — Remove the obsolete Cash Drawer runtime feature (`DrawerModule`, `/dashboard/drawer`, `/reports/cash-drawer`, Cash Drawer report tab, and drawer API helpers) while preserving drawerless manual CASH payments, mixed CASH + UPI + CARD settlement, partial payments, split bills, refunds, audit trails, Owner daily sales reports, and Prisma schema/migrations/RLS intact.
**Status:** COMPLETED — All API unit tests (`37/37` suites, `294/294` tests), live PostgreSQL RLS tests (`2/2` suites, `14/14` tests), web helper tests (`8/8`), API/Web typecheck & lint, Next.js production build (`35/35` routes), removed-route HTTP `404` probes, and live Playwright billing E2E (`1/1` passed) succeeded.

---

## 1. Objective & Verification of Step 4 Decoupling

Before removing any code, the entire repository was searched for references to `DrawerModule`, `CashDrawerSession`, `CashMovement`, `ZReport`, `/reports/cash-drawer`, `/dashboard/drawer`, and drawer permissions/DTOs/helpers.

Confirmation of Step 4 invariants:

- `PaymentsService.recordManualPayment` sets `drawerSessionId: null` on `PaymentAttempt.create` and does not query `CashDrawerSession` or `CashMovement`.
- `ReportsService.getOwnerOverview` and `ReportsService.getSalesReport` compute `CASH`, `UPI`, and `CARD` payment-method totals directly from `PaymentAttempt` rows without querying `CashDrawerSession`.
- `apps/web/src/components/dashboard-shell.tsx` already had the Cash Drawer navigation entry removed during Step 3.

---

## 2. Removed Files & Endpoints

### Backend Files Deleted

- `apps/api/src/modules/drawer/drawer.module.ts`
- `apps/api/src/modules/drawer/drawer.controller.ts`
- `apps/api/src/modules/drawer/drawer.service.ts`
- `apps/api/src/modules/drawer/z-report-pdf.service.ts`
- `apps/api/src/modules/drawer/dto/drawer.dto.ts`
- `apps/api/src/modules/drawer/` (directory removed)
- `apps/api/test/drawer.service.spec.ts`

### Backend Endpoints Removed

- All routes previously mounted under `/api/v1/drawer/*` (`GET /current`, `POST /open`, `POST /:id/movements`, `POST /:id/close`, `GET /sessions`, `GET /z-reports`, `GET /z-reports/:id`, `GET /z-reports/:id/pdf`).
- `GET /api/v1/reports/cash-drawer` (from `ReportsController`).

### Frontend Files & Routes Deleted

- `apps/web/src/app/dashboard/drawer/page.tsx`
- `apps/web/src/app/dashboard/drawer/` (directory removed — route `/dashboard/drawer` now returns HTTP `404`).

---

## 3. Modified Files

| File                                                 | Exact Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :--------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/app.module.ts`                         | Removed `DrawerModule` import and module registration.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `apps/api/src/modules/reports/reports.controller.ts` | Removed `@Get('cash-drawer') getCashDrawerReport(...)` endpoint.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `apps/api/src/modules/reports/reports.service.ts`    | Removed `getCashDrawerReport(...)` method, `CashMovementType` import, and `CashDrawerReconciliationReportDto` import.                                                                                                                                                                                                                                                                                                                                                         |
| `apps/web/src/lib/api-client.ts`                     | Removed `getCurrentDrawerSession`, `openDrawerSession`, `recordCashMovement`, `closeDrawerSession`, `listZReports`, `getZReport`, `listDrawerSessions`, `getZReportPdfUrl`, `getCashDrawerReport`, and unused drawer DTO/helper imports and re-exports (`calculateDrawerExpectedCash`, `calculateDrawerVariance`, `CashDrawerSessionSummaryDto`, `CashDrawerStatus`, `CashMovementSummaryDto`, `CashMovementType`, `ZReportSummaryDto`, `CashDrawerReconciliationReportDto`). |
| `apps/web/src/app/dashboard/reports/page.tsx`        | Removed `Wallet` icon, `getCashDrawerReport`, `CashDrawerReconciliationReportDto`, `drawer` state, `'cash-drawer'` tab definition and JSX panel, and the `getCashDrawerReport(params)` fetch call.                                                                                                                                                                                                                                                                            |
| `apps/api/test/reports.service.spec.ts`              | Removed `CashMovementType` import and `drawerSessions` mock seed; added a runtime trap on `tx.cashDrawerSession.findMany` that throws `'ReportsService must not query cashDrawerSession after Step 7 removal'`; updated Tests #8 and #15 to prove `getOwnerOverview` and `getSalesReport` derive accurate `CASH` (50,000p), `UPI` (44,500p), and `CARD` (47,250p) totals without touching `cashDrawerSession`.                                                                |

---

## 4. Preserved V1 Workflows

- **Drawerless CASH manual payments:** `PaymentsService.recordManualPayment` records `CASH` payments with `drawerSessionId: null` without requiring an active `CashDrawerSession`.
- **Mixed tender & partial settlement:** `CASH`, `UPI`, and `CARD` manual payments, partial payments, and mixed-tender bill settlement continue to work identically.
- **Equal & item split bills:** `SplitBillService` and the Step 5A partial unique index (`uq_active_bill_per_session`) remain intact and verified.
- **Refunds & audit trails:** `PaymentsService.recordRefund` and `AuditLog` entries remain unchanged.
- **Owner daily sales & payment-method reports:** `GET /api/v1/reports/overview` and `GET /api/v1/reports/sales` report accurate `CASH`, `UPI`, and `CARD` totals with zero `cashDrawerSession` queries.
- **Tenant & outlet isolation / RLS:** Prisma models, migrations, `TENANT_SCOPED_MODELS`, and PostgreSQL RLS policies were intentionally left untouched (database cleanup is a separate step).

---

## 5. Repository-Wide Remaining Drawer Reference Classification

Every remaining mention of `drawer`, `CashDrawer`, `CashMovement`, or `ZReport` across the repository was audited and classified below:

### A. Runtime Dependency (Intentionally Preserved, Non-`DrawerModule`)

1. `apps/api/src/modules/payments/payments.service.ts` (line 508): explicitly writes `drawerSessionId: null` on `PaymentAttempt.create` to satisfy the existing nullable foreign-key column in Prisma without touching `CashDrawerSession`.
2. `apps/api/src/modules/printers/printers.controller.ts` (`POST /printers/kick-drawer`), `apps/api/src/modules/printers/printers.service.ts` (`kickCashDrawer`), `apps/api/src/modules/printers/dto/printer.dto.ts` (`KickCashDrawerDto`), and `packages/shared/src/escpos.ts` (`generateCashDrawerKickCommand`, `kickCashDrawer`): hardware RJ11 printer solenoid pulse inside `PrintersModule` (V2 hardware scope, completely independent of `DrawerModule` and `CashDrawerSession`).
3. `packages/shared/src/offline-sync.ts`: `OfflineMutationType.DRAWER_TRANSACTION` enum value in shared offline-sync helper.

### B. Historical Migration / Schema / Shared Contract Dependency (Preserved per Requirement #6)

1. `prisma/schema.prisma`, `prisma/migrations/20261118000000_cash_drawer_and_z_report/*`, and `prisma/rls-policies.sql`: `CashDrawerSession`, `CashMovement`, `ZReport` models, `PaymentAttempt.drawerSessionId`, and their PostgreSQL RLS policies.
2. `packages/database/src/tenant-guard.ts`: `TENANT_SCOPED_MODELS` entries `'CashDrawerSession'`, `'CashMovement'`, `'ZReport'`.
3. `packages/permissions/src/index.ts`: `DRAWER_READ`, `DRAWER_MANAGE`, `DRAWER_KICK` permission constants (note: `DRAWER_KICK` is still used by `PrintersController`).
4. `packages/shared/src/drawer.ts`, `packages/shared/src/enums.ts` (`CashDrawerStatus`, `CashMovementType`, `DRAWER_*` error codes), `packages/shared/src/escpos.ts` (`ThermalZReportPayload`, `generateThermalZReportEscPos`), and `packages/types/src/index.ts` (`CashDrawerStatus`, `CashDrawerSessionSummaryDto`, `ZReportSummaryDto`, `CashDrawerReconciliationReportDto`).

### C. Test / Fixture

1. `apps/api/test/payments.service.spec.ts`: intentional runtime traps on `cashDrawerSession` and `cashMovement` verifying `PaymentsService` never touches drawer tables during manual `CASH` payments or refunds.
2. `apps/api/test/reports.service.spec.ts`: intentional runtime trap on `cashDrawerSession.findMany` verifying `ReportsService` never queries drawer tables.
3. `apps/api/test/printers.service.spec.ts`: tests `printersService.kickCashDrawer` ESC/POS solenoid command.
4. `packages/shared/src/escpos.spec.ts`: unit tests for `generateCashDrawerKickCommand` and `generateThermalZReportEscPos`.

### D. Documentation / Legal Copy / Obsolete Scripts / Unrelated UI Comments

1. `apps/web/src/app/terms/page.tsx` (lines 310–311, 436–438, 712): static legal copy referencing cash drawer / Z-reports.
2. `apps/web/src/components/dashboard-shell.tsx` (line 669: `{/* Mobile Drawer */}`) and `apps/web/src/app/dashboard/billing/page.tsx` (line 246: `// Reset inline drawers`): UI slide-out drawer comments unrelated to cash drawer.
3. `scripts/clean-fake-payment-data.cjs`, `scripts/validate-complete-workflow.cjs` (line 819: `'/dashboard/drawer'`), `scripts/verify-demo-payment-cleanup.cjs`, `scripts/verify-owner-analytics.cjs`, `scripts/verify-phase4-security-financial.cjs`, `scripts/verify-phase5-qr-kds-device.cjs`: legacy verification/cleanup scripts.
4. Historical audit reports under `docs/audit/`.

---

## 6. Verification & Regression Evidence

All checks were executed directly against the workspace after the edits:

| Check                        | Command                                                                                                                      | Result                                                                                                                                                               |
| :--------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting                   | `npx prettier --write` on all 6 modified `.ts`/`.tsx` files                                                                  | Exit `0`                                                                                                                                                             |
| Web Billing Unit Tests       | `pnpm exec tsx --test apps/web/src/features/billing/lib/billing-helpers.test.ts`                                             | **8/8 passed**                                                                                                                                                       |
| API Unit & Integration Suite | `pnpm --filter @autonex/api test`                                                                                            | **37/37 suites passed, 294/294 tests passed** (`payments.service.spec.ts`, `reports.service.spec.ts`, `billing.service.spec.ts`, `split-billing.spec.ts` all passed) |
| Live PostgreSQL RLS Suite    | `pnpm --filter @autonex/api test:rls`                                                                                        | **2/2 suites passed, 14/14 tests passed** (`rls-integration.rls-spec.ts` + `split-bill-constraint.rls-spec.ts`)                                                      |
| API Typecheck & Lint         | `pnpm --filter @autonex/api typecheck` & `pnpm --filter @autonex/api lint`                                                   | Exit `0` (`0` errors; pre-existing `no-explicit-any` warnings in unrelated files)                                                                                    |
| Web Typecheck & Lint         | `pnpm --filter @autonex/web typecheck` & `pnpm --filter @autonex/web lint`                                                   | Exit `0` (`0` errors; 44 pre-existing `no-explicit-any` warnings in unrelated files)                                                                                 |
| Web Production Build         | `pnpm --filter @autonex/web build` (with dev server stopped)                                                                 | Exit `0` (**35/35 routes built**; `/dashboard/drawer` absent; `/dashboard/billing` & `/dashboard/reports` clean)                                                     |
| Removed Route HTTP Probes    | `Invoke-WebRequest` against live API (`:4000`) & Web (`:3000`)                                                               | `GET /api/v1/health -> 200`, `GET /login -> 200`, `GET /api/v1/drawer/current -> 404`, `GET /api/v1/reports/cash-drawer -> 404`, `GET /dashboard/drawer -> 404`      |
| Live Playwright Billing E2E  | `$env:PLAYWRIGHT_BASE_URL='http://localhost:3000'; pnpm --filter @autonex/web exec playwright test e2e/billing-live.spec.ts` | **1/1 passed (14.3s)** — verified real bills, discount, split bill, mixed UPI + drawerless Cash settlement, audit trail, and outlet isolation                        |

---

## 7. Blockers & Deferred Items

- **Runtime Blockers:** None. `DrawerModule`, `/dashboard/drawer`, `/reports/cash-drawer`, and all Cash Drawer UI/API helpers have been cleanly removed with zero regressions.
- **Deferred Database / Shared Package Cleanup:** `CashDrawerSession`, `CashMovement`, `ZReport`, `PaymentAttempt.drawerSessionId`, `prisma/rls-policies.sql` entries, `packages/shared/src/drawer.ts`, and `packages/types` drawer DTOs are intentionally preserved until the dedicated database/schema cleanup step.
