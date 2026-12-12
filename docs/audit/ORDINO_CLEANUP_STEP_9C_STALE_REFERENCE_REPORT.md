# ORDINO — Step 9C: Stale Reference Cleanup Report (Code Only)

**Date:** 2026-12-10
**Source of Truth:** `docs/audit/ORDINO_CLEANUP_STEP_9C_POST_MIGRATION_AUDIT.md`
**Scope:** Code-only removal of references to the 21 deleted Wave 1 Prisma models and 14 deleted Wave 1 enums across `packages/database`, `packages/shared`, `packages/types`, `packages/permissions`, `scripts/`, and tests/fixtures. Zero modifications to Prisma schema, migrations, generated Prisma Client, `prisma/rls-policies.sql`, database objects, historical docs, or Git state.
**Status:** COMPLETED — All workspace package builds/tests (`@autonex/types`, `@autonex/shared` 56/56, `@autonex/permissions` 4/4, `@autonex/database` 3/3), API Jest (`30/30` suites, `219/219` tests), live PostgreSQL RLS (`2/2` suites, `14/14` tests), and API/Web typecheck & lint (`0` errors) passed.

---

## 1. Files Deleted (12 Exclusive Wave 1 Package Files)

Deleted exclusively from `packages/shared/src/` (all 51 exported symbols confirmed to have `0` callers in `apps/api/src`, `apps/web/src`, and `apps/api/test`):

- `packages/shared/src/inventory.ts` & `packages/shared/src/inventory.spec.ts`
- `packages/shared/src/recipe-costing.ts` & `packages/shared/src/recipe-costing.spec.ts`
- `packages/shared/src/channels.ts` & `packages/shared/src/channels.spec.ts`
- `packages/shared/src/communication.ts` & `packages/shared/src/communication.spec.ts`
- `packages/shared/src/reservations.ts` & `packages/shared/src/reservations.spec.ts`
- `packages/shared/src/multistore-franchise.ts` & `packages/shared/src/multistore-franchise.spec.ts`

Also cleared stale compiled `dist/` directories in `packages/{types,shared,permissions,database}` before rebuilding so no orphaned `.js`/`.d.ts`/`.spec.js` artifacts remain.

---

## 2. Files Modified (9 Files)

| File                                           | Exact Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/database/src/database.spec.ts`       | Replaced the 4 stale Wave 1 assertions (`ChannelIntegration`, `CentralKitchenIndent`, `ProductionBatch`, `FranchiseSettlement`) with positive assertions covering retained V1, historical (`CashDrawerSession`, `ServiceRequest`), and investigation (`Customer`, `DailyTokenSequence`, `FoodWasteLog`, `PrinterDevice`) models, plus an explicit negative assertion proving all 21 dropped Wave 1 models are absent from `TENANT_SCOPED_MODELS`.                                                                                                |
| `packages/shared/src/index.ts`                 | Removed the 6 deleted barrel exports (`inventory`, `recipe-costing`, `channels`, `communication`, `reservations`, `multistore-franchise`). Preserved `drawer`, `service-requests`, `customer-loyalty`, `escpos`, `offline-sync`, and all V1 exports.                                                                                                                                                                                                                                                                                             |
| `packages/shared/src/enums.ts`                 | Removed ONLY the Wave 1 enums (`CommunicationChannel`, `CommunicationType`, `CommunicationStatus`, `CommunicationProviderType`, `InventoryUnit`, `StockMovementType`, `StockTransferStatus`, `StockDeductionStatus`, `ReservationStatus`, `ReservationSource`, `WaitlistStatus`) and Wave 1 error codes (`INVENTORY_*`, `RECIPE_*`, `RESERVATION_*`, `WAITLIST_*`, etc.). Preserved `OrderChannel`, `CashDrawerStatus`, `CashMovementType`, `ServiceRequestType`, `ServiceRequestStatus`, `LoyaltyTransactionType`, `Coupon*`, and all V1 enums. |
| `packages/types/src/index.ts`                  | Removed ONLY the Wave 1 enums (`Communication*`, `InventoryUnit`, `StockMovementType`, `StockTransferStatus`, `StockDeductionStatus`) and Phase 8/9 Inventory & Recipe DTO interfaces. Preserved all V1, historical (`CashDrawer*`, `ServiceRequest*`), and investigation (`Customer*`, `Coupon*`, `Loyalty*`) types.                                                                                                                                                                                                                            |
| `packages/permissions/src/index.ts`            | Removed ONLY the Wave 1 permission codes (`INVENTORY_*`, `RECIPE_*`, `CHANNEL_*`, `COMMUNICATION_*`, `RESERVATION_*`, `WAITLIST_*`, `CENTRAL_KITCHEN_*`, `FRANCHISE_*`, `MULTISTORE_*`) from `Permissions`, `PERMISSION_CATALOG`, and `SYSTEM_ROLE_PERMISSIONS`. Preserved all V1, `DRAWER_*`, `CUSTOMER_*`, `LOYALTY_*`, `FEEDBACK_*`, `PRINTER_*`, `WASTE_*`, and `APPROVAL_*` permissions.                                                                                                                                                    |
| `packages/permissions/src/permissions.spec.ts` | Removed the 2 obsolete tests for Phase 4B Communication and Phase 4C Reservation/Waitlist permissions; preserved all V1 and Phase 1 POS permission tests.                                                                                                                                                                                                                                                                                                                                                                                        |
| `scripts/validate-complete-workflow.cjs`       | Removed Scenario 13 (`/inventory/dashboard`, `/recipes/consumption/preview/*`) and the `/dashboard/inventory`, `/dashboard/recipes` entries from `navRoutes`.                                                                                                                                                                                                                                                                                                                                                                                    |
| `scripts/verify-phase4-security-financial.cjs` | Removed obsolete Test 3.7 (`GET /recipes/dashboard`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `scripts/verify-phase6-backup-recovery.cjs`    | Removed `inventory_items`, `outlet_stocks`, `stock_movements`, and `recipes` from `coreTables`; preserved all V1, historical (`cash_drawer_sessions`, `cash_movements`, `z_reports`), and investigation (`customers`, `customer_loyalty_ledgers`) tables.                                                                                                                                                                                                                                                                                        |

---

## 3. Preserved Scope (Untouched)

- **Prisma & Database:** `prisma/schema.prisma`, all 30 migration files under `prisma/migrations/`, generated `@prisma/client`, `prisma/rls-policies.sql`, and the PostgreSQL database were not modified.
- **Retained Models & Packages:** All 39 V1 models, 4 historical models (`CashDrawerSession`, `CashMovement`, `ZReport`, `ServiceRequest`), and 9 investigation models (`Customer`, `Coupon`, `CustomerFeedback`, `CustomerLoyaltyLedger`, `LoyaltyProgramConfig`, `CouponRedemption`, `PrinterDevice`, `FoodWasteLog`, `DailyTokenSequence`) plus their package helpers/types remain intact.
- **Historical Docs:** All audit reports under `docs/audit/` were preserved untouched.

---

## 4. Verification & Test Results

| Check                                | Command                                                                                     | Result                                                               |
| :----------------------------------- | :------------------------------------------------------------------------------------------ | :------------------------------------------------------------------- |
| Formatting                           | `npx prettier --write` on all 9 modified files                                              | Exit `0`                                                             |
| `@autonex/types` Build               | `pnpm --filter @autonex/types build` (clean `dist/`)                                        | Exit `0` (`0` errors)                                                |
| `@autonex/shared` Build & Tests      | `pnpm --filter @autonex/shared build && pnpm --filter @autonex/shared test` (clean `dist/`) | **56/56 tests passed** (`9` suites)                                  |
| `@autonex/permissions` Build & Tests | `pnpm --filter @autonex/permissions test` (clean `dist/`)                                   | **4/4 tests passed**                                                 |
| `@autonex/database` Build & Tests    | `pnpm --filter @autonex/database test` (clean `dist/`)                                      | **3/3 tests passed**                                                 |
| API Jest Suite                       | `pnpm --filter @autonex/api test`                                                           | **30/30 suites passed, 219/219 tests passed**                        |
| Live PostgreSQL RLS Suite            | `pnpm --filter @autonex/api test:rls`                                                       | **2/2 suites passed, 14/14 tests passed**                            |
| API Typecheck & Lint                 | `pnpm --filter @autonex/api typecheck` & `pnpm --filter @autonex/api lint`                  | Exit `0` (**0 errors**; 163 pre-existing `no-explicit-any` warnings) |
| Web Typecheck & Lint                 | `pnpm --filter @autonex/web typecheck` & `pnpm --filter @autonex/web lint`                  | Exit `0` (**0 errors**; 12 pre-existing `no-explicit-any` warnings)  |

_(Note: Production `next build` was intentionally NOT run because the Next.js dev server is running, per Requirement #9.)_

---

## 5. Post-Cleanup Repository-Wide Reference Scan

Scanned all code/script/test files across `apps/api/src`, `apps/api/test`, `apps/web/src`, `apps/web/e2e`, `packages/`, `scripts/`, and `prisma/seed*` for the 21 dropped models, 21 dropped table names, and 14 dropped enums:

| Area                                              | Remaining Matches | Classification & Retention Reason                                                                                                                                                                                              |
| :------------------------------------------------ | :---------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src`                                    |       **0**       | Clean.                                                                                                                                                                                                                         |
| `apps/web/src`                                    |       **0**       | Clean.                                                                                                                                                                                                                         |
| `apps/web/e2e`                                    |       **0**       | Clean.                                                                                                                                                                                                                         |
| `prisma/seed*`                                    |       **0**       | Clean.                                                                                                                                                                                                                         |
| `scripts/`                                        |       **0**       | Clean.                                                                                                                                                                                                                         |
| `packages/database/src/database.spec.ts`          |       **1**       | **Test (Intentional Negative Guard):** Explicitly asserts all 21 dropped Wave 1 models are `false` in `TENANT_SCOPED_MODELS`.                                                                                                  |
| `apps/api/test/rls-integration.rls-spec.ts`       |       **1**       | **Test (Intentional Negative Guard):** Queries `pg_class` to confirm dropped MultiStore tables (`central_kitchen_indents`, `production_batches`, `outlet_menu_overrides`, `franchise_settlements`) do not exist in PostgreSQL. |
| `apps/api/test/step8-v1-module-isolation.spec.ts` |       **1**       | **Test (Intentional Negative Guard):** Asserts `MenusService` never touches `recipe` delegate.                                                                                                                                 |
| `prisma/migrations/*`                             |     Retained      | **Historical Migrations:** Preserved verbatim to maintain Prisma migration history.                                                                                                                                            |
| `docs/audit/*`                                    |     Retained      | **Historical Documentation:** Preserved verbatim as audit trail.                                                                                                                                                               |
