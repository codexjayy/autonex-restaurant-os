# ORDINO — Step 9C: Wave 1 Safe Database Cleanup Report

**Date:** 2026-12-10
**Scope:** Execute **Wave 1** from `docs/audit/ORDINO_CLEANUP_STEP_9_DATABASE_AUDIT.md` — drop ONLY the 21 empty, zero-caller out-of-scope Prisma models and 14 exclusive PostgreSQL enums, align `prisma/rls-policies.sql` with the Step 5A `uq_active_bill_per_session` partial unique index predicate, and synchronize `packages/database/src/tenant-guard.ts` and `apps/api/src/common/prisma/prisma.service.ts`.
**Environment:** Development database `autonex` (`localhost:5432`) only. Production untouched.
**Status:** COMPLETED — Migration applied cleanly, Prisma Client v6.19.3 regenerated, 100% of V1 / historical / investigation rows preserved identically, API Jest (`30/30` suites, `219/219` tests), live PostgreSQL RLS (`2/2` suites, `14/14` tests), API/Web typecheck & lint (`0` errors), Web production build (`27/27` routes), and live Playwright billing E2E (`1/1` passed) all verified.

---

## 1. Pre-Migration Backup Verification

Before any schema or database change was applied, a full plain-SQL recoverable backup of the development database `autonex` was created with PostgreSQL 18 `pg_dump`:

- **Tool:** `C:\Program Files\PostgreSQL\18\bin\pg_dump.exe --format=plain --no-owner`
- **Backup File:** `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\autonex_pre_step9c_backup.sql`
- **Verified Size:** `2,763,613` bytes (`2.64 MB`), `12,000` lines.

---

## 2. Exact Dropped Tables (21) & Enums (14)

### Dropped Tables (Strict Child-Before-Parent Foreign-Key Order)

1. **MultiStore / Central Kitchen / Franchise (5):** `central_kitchen_indent_items`, `central_kitchen_indents`, `production_batches`, `outlet_menu_overrides`, `franchise_settlements`
2. **Recipes (4):** `recipe_items`, `recipe_histories`, `order_stock_deductions`, `recipes`
3. **Inventory (6):** `stock_transfer_items`, `stock_transfers`, `stock_movements`, `outlet_stocks`, `inventory_items`, `inventory_categories`
4. **Reservations & Waitlist (2):** `reservations`, `waitlist_entries`
5. **Sales Channels (1):** `channel_integrations`
6. **Communication / WhatsApp (3):** `communication_logs`, `communication_configs`, `customer_consents`

### Dropped Exclusive PostgreSQL Enum Types (14)

`InventoryUnit`, `StockMovementType`, `StockTransferStatus`, `StockDeductionStatus`, `CommunicationChannel`, `CommunicationType`, `CommunicationStatus`, `CommunicationProviderType`, `ReservationStatus`, `ReservationSource`, `WaitlistStatus`, `IndentStatus`, `ProductionBatchStatus`, `FranchiseSettlementStatus`.

### Explicitly Preserved Scope (Zero Changes)

- **All 39 V1 models** (`Tenant`, `Outlet`, `User`, `PasswordResetToken`, `Membership`, `RefreshToken`, `AuditLog`, `TenantSettings`, `OutletSettings`, `Role`, `Permission`, `RolePermission`, `Invitation`, `Session`, `Category`, `MenuItem`, `ModifierGroup`, `ModifierOption`, `RestaurantTable`, `TableQrToken`, `DiningSession`, `SessionGuest`, `Order`, `OrderItem`, `OrderEvent`, `OutboxEvent`, `Bill`, `BillLine`, `PaymentAttempt`, `PaymentAllocation`, `Refund`, `WebhookEvent`, `Plan`, `Subscription`, `SubscriptionInvoice`, `SupportCase`, `SupportCaseNote`, `PlatformSettings`, `ManagerApproval`).
- **All 4 Historical-Data models:** `CashDrawerSession` (3 rows), `CashMovement` (6 rows), `ZReport` (3 rows), `ServiceRequest` (7 rows).
- **All 9 `NEEDS INVESTIGATION` models:** `Customer` (63), `Coupon` (33), `CustomerFeedback` (21), `CustomerLoyaltyLedger` (1), `LoyaltyProgramConfig` (1), `CouponRedemption` (0), `PrinterDevice` (0), `FoodWasteLog` (0), `DailyTokenSequence` (3).
- **Shared Enums Preserved:** `OrderChannel` (`orders`), `OutletType` (`outlets`), `FranchiseModel` (`outlets`).
- **All 29 previously applied migration files** remain untouched.

---

## 3. Forward-Only Migration & Historical Resolution Note

- **New Migration Created:** `prisma/migrations/20261210152000_step9c_wave1_drop_unused_tables/migration.sql`
- **Embedded Zero-Row Safety Guard:** Begins with a `DO $$` block that checks `COUNT(*)` on every one of the 21 tables and raises an exception to abort the migration if any table contains `> 0` rows.
- **Exact Migration Actions:**
  1. Executes zero-row safety guard across all 21 target tables.
  2. Drops all 21 exclusive `tenant_isolation_*` RLS policies (`DROP POLICY IF EXISTS`).
  3. Drops all 21 tables in strict child-before-parent order (`DROP TABLE IF EXISTS`).
  4. Drops all 14 exclusive PostgreSQL enum types (`DROP TYPE IF EXISTS`).
- **Historical `_prisma_migrations` Note:** During `prisma migrate status`, 3 pre-existing historical migrations (`20261124000200_phase4c_reservations_and_waitlist`, `20261124000300_phase6_multi_store_central_kitchen_and_franchise`, `20261128000000_phase1_step2_rls_hardening`) were already present in PostgreSQL from prior direct schema application but unrecorded in `_prisma_migrations`. They were marked via `prisma migrate resolve --applied` without modifying any historical migration file, and then `prisma migrate deploy` applied `20261210152000_step9c_wave1_drop_unused_tables` cleanly (`Database schema is up to date!`).

---

## 4. Files Modified / Created

| File                                                                             | Exact Changes                                                                                                                                                                                                                                                      |
| :------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                           | Removed ONLY the 21 Wave 1 models, 14 exclusive enums, and their back-relation fields on `Tenant`, `Outlet`, `Membership`, `MenuItem`, `RestaurantTable`, `Order`, and `Customer`. Validated with `prisma validate` (`52` models, `45` enums remaining).           |
| `prisma/migrations/20261210152000_step9c_wave1_drop_unused_tables/migration.sql` | **Created** forward-only Wave 1 migration with embedded zero-row safety guard.                                                                                                                                                                                     |
| `prisma/rls-policies.sql`                                                        | Removed the 21 dropped tables from `strict_tenant_tables` AND aligned `uq_active_bill_per_session` (lines 55–57) with the Step 5A predicate: `WHERE status <> 'VOID' AND parent_bill_id IS NULL`.                                                                  |
| `packages/database/src/tenant-guard.ts`                                          | Removed the 21 dropped model names from `TENANT_SCOPED_MODELS` (retained all 39 V1, 4 historical, and 9 investigation models).                                                                                                                                     |
| `apps/api/src/common/prisma/prisma.service.ts`                                   | Removed the 21 obsolete `appClient.<model>` delegating getters that no longer exist on the regenerated Prisma Client.                                                                                                                                              |
| `apps/api/test/rls-integration.rls-spec.ts`                                      | Replaced the obsolete Phase 6 MultiStore cross-tenant read check with a live RLS cross-tenant read check on V1 `bill`, `paymentAttempt`, `diningSession`, and `order` tables plus a `pg_class` assertion confirming the dropped MultiStore tables no longer exist. |

---

## 5. Before vs. After PostgreSQL Verification (`autonex_admin`, Read-Only)

| Database Metric                 | Before Step 9C | After Step 9C |                                 Delta                                  |
| :------------------------------ | :------------: | :-----------: | :--------------------------------------------------------------------: |
| Prisma Models (`schema.prisma`) |       73       |    **52**     |                             `-21` (exact)                              |
| Prisma Enums (`schema.prisma`)  |       59       |    **45**     |                             `-14` (exact)                              |
| Live PostgreSQL `public` Tables |       74       |    **53**     |            `-21` (exact; 52 models + `_prisma_migrations`)             |
| Live PostgreSQL Foreign Keys    |      209       |    **148**    |                 `-61` (exclusively on dropped tables)                  |
| Live PostgreSQL RLS Policies    |       68       |    **47**     |                             `-21` (exact)                              |
| Live PostgreSQL Partial Indexes |       10       |    **10**     | `0` (all 10 preserved, including Step 5A `uq_active_bill_per_session`) |

### Row Count Preservation Spot-Check (Before → After)

- **V1 Operational & Financial Tables:** `tenants` (`80 → 80`), `outlets` (`85 → 85`), `users` (`180 → 180`), `memberships` (`182 → 182`), `audit_logs` (`1471 → 1471`), `categories` (`83 → 83`), `menu_items` (`163 → 163`), `restaurant_tables` (`208 → 208`), `dining_sessions` (`222 → 222`), `orders` (`189 → 189`), `order_items` (`227 → 227`), `bills` (`25 → 25`), `bill_lines` (`94 → 94`), `payment_attempts` (`28 → 28`), `payment_allocations` (`28 → 28`), `subscriptions` (`75 → 75`).
- **Historical-Data Tables:** `cash_drawer_sessions` (`3 → 3`), `cash_movements` (`6 → 6`), `z_reports` (`3 → 3`), `service_requests` (`7 → 7`), `payment_attempts.drawer_session_id IS NOT NULL` (`4 → 4`).
- **`NEEDS INVESTIGATION` Tables:** `customers` (`63 → 63`), `coupons` (`33 → 33`), `customer_feedbacks` (`21 → 21`), `customer_loyalty_ledgers` (`1 → 1`), `loyalty_program_configs` (`1 → 1`), `daily_token_sequences` (`3 → 3`), `dining_sessions.customer_id IS NOT NULL` (`13 → 13`), `bills.customer_id IS NOT NULL` (`1 → 1`).

---

## 6. Verification & Regression Test Results

| Check                                     | Command                                                                                                                      | Result                                                                                                                                 |
| :---------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma Schema Validation                  | `npx prisma validate --schema=prisma/schema.prisma`                                                                          | Exit `0` — `The schema at prisma\schema.prisma is valid`                                                                               |
| Prisma Migration Deploy & Client Generate | `npx prisma migrate deploy` & `npx prisma generate`                                                                          | Exit `0` — `20261210152000_step9c_wave1_drop_unused_tables` applied; Prisma Client v6.19.3 generated; `Database schema is up to date!` |
| API Jest Suite                            | `pnpm --filter @autonex/api test`                                                                                            | **30/30 suites passed, 219/219 tests passed**                                                                                          |
| Live PostgreSQL RLS Suite                 | `pnpm --filter @autonex/api test:rls`                                                                                        | **2/2 suites passed, 14/14 tests passed** (`rls-integration.rls-spec.ts` + `split-bill-constraint.rls-spec.ts`)                        |
| API Typecheck & Lint                      | `pnpm --filter @autonex/api typecheck` & `pnpm --filter @autonex/api lint`                                                   | Exit `0` (**0 errors**)                                                                                                                |
| Web Typecheck & Lint                      | `pnpm --filter @autonex/web typecheck` & `pnpm --filter @autonex/web lint`                                                   | Exit `0` (**0 errors**, 12 pre-existing warnings)                                                                                      |
| Web Production Build                      | `pnpm --filter @autonex/web build` (with dev server stopped)                                                                 | Exit `0` (**27/27 routes built cleanly**)                                                                                              |
| Live Playwright Billing E2E               | `$env:PLAYWRIGHT_BASE_URL='http://localhost:3000'; pnpm --filter @autonex/web exec playwright test e2e/billing-live.spec.ts` | **1/1 passed (11.9s)** against migrated PostgreSQL, live NestJS API, and Next.js frontend (after closing stale E2E session on `T06`)   |

---

## 7. Remaining Deferred Waves (Untouched in Step 9C)

- **Wave 2 (`PrinterDevice`):** Still queried by `OfflineSyncService` (`apps/api/src/modules/sync/offline-sync.service.ts:79`); deferred until explicitly decoupled.
- **Wave 3 (Historical & Investigation Tables):** `CashDrawerSession`, `CashMovement`, `ZReport`, `ServiceRequest`, `CustomersModule` (6 tables), `FoodWasteLog`, and `DailyTokenSequence` remain completely intact with all historical data preserved.
