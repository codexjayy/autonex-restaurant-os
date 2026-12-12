# ORDINO — Cleanup Step 9 (Phase A & B): Database, Prisma & RLS Read-Only Audit

**Date:** 2026-12-10
**Mode:** Strictly **READ-ONLY** (Zero edits to `prisma/schema.prisma`, migrations, `prisma/rls-policies.sql`, database tables/rows, or application source code)
**Live Database Inspected:** PostgreSQL database `autonex` via read-only transaction (`SET TRANSACTION READ ONLY`) using `autonex_admin` (`BYPASSRLS`) for accurate cross-tenant row counts and `pg_constraint` / `pg_policies` / `pg_indexes` catalog inspection.

---

## Executive Summary

| Metric                                           |              Verified Count               |
| :----------------------------------------------- | :---------------------------------------: |
| Prisma Models (`prisma/schema.prisma`)           |                  **73**                   |
| Prisma Enums (`prisma/schema.prisma`)            |                  **59**                   |
| Applied Migration Folders (`prisma/migrations/`) |                  **29**                   |
| Live PostgreSQL `public` Tables                  | **74** (73 models + `_prisma_migrations`) |
| Live PostgreSQL Foreign Keys (`pg_constraint`)   |                  **209**                  |
| Live PostgreSQL RLS Policies (`pg_policies`)     |                  **68**                   |
| Live PostgreSQL Partial Indexes (`pg_indexes`)   |                  **10**                   |

### Classification Breakdown (All 73 Prisma Models)

| Classification                 | Model Count | Summary                                                                                                                                                                                                                                                           |
| :----------------------------- | :---------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`PRESERVE FOR V1`**          |   **39**    | Core V1 operational, auth, tenancy, menu, QR, ordering, KDS, billing, payment, subscription, support, and manager-approval tables.                                                                                                                                |
| **`SAFE TO REMOVE`**           |   **21**    | **0 rows**, **0 runtime callers**, **0 incoming FKs from V1 tables** (Inventory, Recipes, Reservations/Waitlist, MultiStore/Central Kitchen/Franchise, Sales Channels, Communication/WhatsApp).                                                                   |
| **`PRESERVE HISTORICAL DATA`** |    **4**    | **0 active runtime callers**, but contain **non-zero live rows** (`cash_drawer_sessions`=3, `cash_movements`=6, `z_reports`=3, `service_requests`=7; plus 4 non-null `payment_attempts.drawer_session_id` FKs). Must be archived/exported before any future drop. |
| **`NEEDS INVESTIGATION`**      |    **9**    | Still referenced by retained modules/services: `CustomersModule` (6 models, live rows), `OfflineSyncService` (`PrinterDevice`, 0 rows), `KitchenModule` (`FoodWasteLog`, 0 rows), and `OrderingModule` (`DailyTokenSequence`, 3 rows).                            |

---

## 1. Complete Database Inventory & Live PostgreSQL Verification

### A. `PRESERVE FOR V1` (39 Models)

| Model                 | PG Table                | Live Rows | RLS Policy                               | Active Runtime Callers (`apps/api/src`)                                                                             |
| :-------------------- | :---------------------- | :-------: | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| `Tenant`              | `tenants`               |    80     | `tenant_isolation_tenants`               | 7 files (`auth`, `tenancy`, `admin`, `subscriptions`, etc.)                                                         |
| `Outlet`              | `outlets`               |    85     | `tenant_isolation_outlets`               | 12 files (`tenancy`, `menus`, `tables`, `ordering`, `billing`, `reports`, etc.)                                     |
| `User`                | `users`                 |    180    | Global (no RLS)                          | 4 files (`auth`, `admin`, `tenancy`)                                                                                |
| `PasswordResetToken`  | `password_reset_tokens` |     0     | Global (no RLS)                          | 1 file (`auth`)                                                                                                     |
| `Membership`          | `memberships`           |    182    | `tenant_isolation_memberships`           | 7 files (`auth`, `tenancy`, `admin`)                                                                                |
| `RefreshToken`        | `refresh_tokens`        |    766    | `tenant_isolation_refresh_tokens`        | 3 files (`auth`)                                                                                                    |
| `AuditLog`            | `audit_logs`            |   1,471   | `tenant_isolation_audit_logs`            | 20 files (all V1 mutating services)                                                                                 |
| `TenantSettings`      | `tenant_settings`       |    75     | `tenant_isolation_tenant_settings`       | 2 files (`tenancy`, `admin`)                                                                                        |
| `OutletSettings`      | `outlet_settings`       |    76     | `tenant_isolation_outlet_settings`       | 6 files (`tenancy`, `tables`, `billing`, `ordering`)                                                                |
| `Role`                | `roles`                 |     5     | `tenant_isolation_roles` + `_write`      | 2 files (`auth`, `tenancy`)                                                                                         |
| `Permission`          | `permissions`           |    29     | Global (no RLS)                          | 1 file (`tenancy`) + `prisma/seed.ts`                                                                               |
| `RolePermission`      | `role_permissions`      |    80     | Global (no RLS)                          | Loaded via `Role.rolePermissions` relation + `prisma/seed.ts`                                                       |
| `Invitation`          | `invitations`           |     0     | `tenant_isolation_invitations`           | 2 files (`auth`)                                                                                                    |
| `Session`             | `sessions`              |    546    | `tenant_isolation_sessions`              | 2 files (`auth`)                                                                                                    |
| `Category`            | `categories`            |    83     | `tenant_isolation_categories`            | 4 files (`menus`, `tables`, `sync`)                                                                                 |
| `MenuItem`            | `menu_items`            |    163    | `tenant_isolation_menu_items`            | 7 files (`menus`, `ordering`, `tables`, `reports`, `sync`)                                                          |
| `ModifierGroup`       | `modifier_groups`       |    30     | `tenant_isolation_modifier_groups`       | 1 file (`menus`) + nested includes                                                                                  |
| `ModifierOption`      | `modifier_options`      |    60     | `tenant_isolation_modifier_options`      | 1 file (`menus`) + nested includes                                                                                  |
| `RestaurantTable`     | `restaurant_tables`     |    208    | `tenant_isolation_restaurant_tables`     | 10 files (`tables`, `sessions`, `ordering`, `billing`, `payments`, `sync`)                                          |
| `TableQrToken`        | `table_qr_tokens`       |    182    | `tenant_isolation_table_qr_tokens`       | 2 files (`tables`, `ordering`)                                                                                      |
| `DiningSession`       | `dining_sessions`       |    222    | `tenant_isolation_dining_sessions`       | 13 files (`sessions`, `ordering`, `tables`, `billing`, `payments`, `kitchen`)                                       |
| `SessionGuest`        | `session_guests`        |    116    | `tenant_isolation_session_guests`        | 4 files (`sessions`, `ordering`, `billing`, `payments`)                                                             |
| `Order`               | `orders`                |    189    | `tenant_isolation_orders`                | 10 files (`ordering`, `sessions`, `kitchen`, `billing`, `reports`, `sync`)                                          |
| `OrderItem`           | `order_items`           |    227    | `tenant_isolation_order_items`           | 4 files (`ordering`, `sessions`, `billing`, `reports`)                                                              |
| `OrderEvent`          | `order_events`          |    336    | `tenant_isolation_order_events`          | 2 files (`ordering`, `kitchen`)                                                                                     |
| `OutboxEvent`         | `outbox_events`         |    675    | `tenant_isolation_outbox_events`         | 8 files (`outbox`, `ordering`, `kitchen`, `sessions`, `billing`, `payments`)                                        |
| `Bill`                | `bills`                 |    25     | `tenant_isolation_bills`                 | 11 files (`billing`, `payments`, `sessions`, `reports`)                                                             |
| `BillLine`            | `bill_lines`            |    94     | `tenant_isolation_bill_lines`            | 3 files (`billing`)                                                                                                 |
| `PaymentAttempt`      | `payment_attempts`      |    28     | `tenant_isolation_payment_attempts`      | 6 files (`payments`, `billing`, `reports`, `sync`)                                                                  |
| `PaymentAllocation`   | `payment_allocations`   |    28     | `tenant_isolation_payment_allocations`   | 1 file (`payments`)                                                                                                 |
| `Refund`              | `refunds`               |     0     | `tenant_isolation_refunds`               | 3 files (`payments`, `reports`)                                                                                     |
| `WebhookEvent`        | `webhook_events`        |     0     | `tenant_isolation_webhook_events`        | 1 file (`payments` webhook idempotency)                                                                             |
| `Plan`                | `plans`                 |     5     | Global (no RLS)                          | 2 files (`subscriptions`, `admin`)                                                                                  |
| `Subscription`        | `subscriptions`         |    75     | `tenant_isolation_subscriptions`         | 5 files (`subscriptions`, `admin`, `tenancy`)                                                                       |
| `SubscriptionInvoice` | `subscription_invoices` |     4     | `tenant_isolation_subscription_invoices` | 1 file (`subscriptions`)                                                                                            |
| `SupportCase`         | `support_cases`         |     0     | `tenant_isolation_support_cases`         | 2 files (`subscriptions`, `admin`)                                                                                  |
| `SupportCaseNote`     | `support_case_notes`    |     0     | `tenant_isolation_support_case_notes`    | 1 file (`admin`)                                                                                                    |
| `PlatformSettings`    | `platform_settings`     |     1     | Global (no RLS)                          | 1 file (`admin`)                                                                                                    |
| `ManagerApproval`     | `manager_approvals`     |     0     | `tenant_isolation_manager_approvals`     | 3 files (`auth/manager-approval.service.ts`, `tables/table-operations.service.ts`, `kitchen/food-waste.service.ts`) |

---

### B. `SAFE TO REMOVE` (21 Models — 0 Rows, 0 Runtime Callers, 0 V1 Incoming FKs)

| Domain        | Model                      | PG Table                       | Live Rows | RLS Policy                                      | Incoming FKs (All Within Removed Set)                                                                                                                          |
| :------------ | :------------------------- | :----------------------------- | :-------: | :---------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inventory     | `InventoryCategory`        | `inventory_categories`         |     0     | `tenant_isolation_inventory_categories`         | `inventory_items.category_id (SET NULL)`                                                                                                                       |
| Inventory     | `InventoryItem`            | `inventory_items`              |     0     | `tenant_isolation_inventory_items`              | `central_kitchen_indent_items`, `outlet_stocks`, `production_batches`, `recipe_items`, `stock_movements`, `stock_transfer_items` (all `CASCADE`)               |
| Inventory     | `OutletStock`              | `outlet_stocks`                |     0     | `tenant_isolation_outlet_stocks`                | None                                                                                                                                                           |
| Inventory     | `StockMovement`            | `stock_movements`              |     0     | `tenant_isolation_stock_movements`              | None                                                                                                                                                           |
| Inventory     | `StockTransfer`            | `stock_transfers`              |     0     | `tenant_isolation_stock_transfers`              | `stock_transfer_items.transfer_id (CASCADE)`                                                                                                                   |
| Inventory     | `StockTransferItem`        | `stock_transfer_items`         |     0     | `tenant_isolation_stock_transfer_items`         | None                                                                                                                                                           |
| Recipes       | `Recipe`                   | `recipes`                      |     0     | `tenant_isolation_recipes`                      | `production_batches.recipe_id (SET NULL)`, `recipe_histories.recipe_id (CASCADE)`, `recipe_items.recipe_id (CASCADE)`, `recipe_items.sub_recipe_id (RESTRICT)` |
| Recipes       | `RecipeItem`               | `recipe_items`                 |     0     | `tenant_isolation_recipe_items`                 | None                                                                                                                                                           |
| Recipes       | `RecipeHistory`            | `recipe_histories`             |     0     | `tenant_isolation_recipe_histories`             | None                                                                                                                                                           |
| Recipes       | `OrderStockDeduction`      | `order_stock_deductions`       |     0     | `tenant_isolation_order_stock_deductions`       | None                                                                                                                                                           |
| Reservations  | `Reservation`              | `reservations`                 |     0     | `tenant_isolation_reservations`                 | None                                                                                                                                                           |
| Reservations  | `WaitlistEntry`            | `waitlist_entries`             |     0     | `tenant_isolation_waitlist_entries`             | None                                                                                                                                                           |
| MultiStore    | `CentralKitchenIndent`     | `central_kitchen_indents`      |     0     | `tenant_isolation_central_kitchen_indents`      | `central_kitchen_indent_items.indent_id (CASCADE)`                                                                                                             |
| MultiStore    | `CentralKitchenIndentItem` | `central_kitchen_indent_items` |     0     | `tenant_isolation_central_kitchen_indent_items` | None                                                                                                                                                           |
| MultiStore    | `ProductionBatch`          | `production_batches`           |     0     | `tenant_isolation_production_batches`           | None                                                                                                                                                           |
| MultiStore    | `OutletMenuOverride`       | `outlet_menu_overrides`        |     0     | `tenant_isolation_outlet_menu_overrides`        | None                                                                                                                                                           |
| MultiStore    | `FranchiseSettlement`      | `franchise_settlements`        |     0     | `tenant_isolation_franchise_settlements`        | None                                                                                                                                                           |
| Channels      | `ChannelIntegration`       | `channel_integrations`         |     0     | `tenant_isolation_channel_integrations`         | None                                                                                                                                                           |
| Communication | `CommunicationConfig`      | `communication_configs`        |     0     | `tenant_isolation_communication_configs`        | None                                                                                                                                                           |
| Communication | `CommunicationLog`         | `communication_logs`           |     0     | `tenant_isolation_communication_logs`           | None                                                                                                                                                           |
| Communication | `CustomerConsent`          | `customer_consents`            |     0     | `tenant_isolation_customer_consents`            | None                                                                                                                                                           |

---

### C. `PRESERVE HISTORICAL DATA` (4 Models — 0 Active Runtime Callers, Non-Zero Live Rows)

| Domain           | Model               | PG Table               | Live Rows | RLS Policy                              | FK / Index Impact                                                                                                                                                                                                                        |
| :--------------- | :------------------ | :--------------------- | :-------: | :-------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cash Drawer      | `CashDrawerSession` | `cash_drawer_sessions` |   **3**   | `tenant_isolation_cash_drawer_sessions` | Incoming FKs: `payment_attempts.drawer_session_id (SET NULL)` (**4 non-null rows**), `cash_movements.drawer_session_id (CASCADE)`, `z_reports.drawer_session_id (CASCADE)`. Partial unique index: `uq_active_drawer_session_per_outlet`. |
| Cash Drawer      | `CashMovement`      | `cash_movements`       |   **6**   | `tenant_isolation_cash_movements`       | Child of `cash_drawer_sessions`.                                                                                                                                                                                                         |
| Cash Drawer      | `ZReport`           | `z_reports`            |   **3**   | `tenant_isolation_z_reports`            | Child of `cash_drawer_sessions`.                                                                                                                                                                                                         |
| Service Requests | `ServiceRequest`    | `service_requests`     |   **7**   | `tenant_isolation_service_requests`     | 0 incoming FKs; historical guest service call logs exist in DB.                                                                                                                                                                          |

> [!WARNING]
> Dropping `cash_drawer_sessions`, `cash_movements`, `z_reports`, or `service_requests` without first archiving/exporting their rows would destroy historical shift/payment-link records (`4` `payment_attempts` currently reference `cash_drawer_sessions`). Keep read-only or export before any future drop.

---

### D. `NEEDS INVESTIGATION` (9 Models — Active Callers or Deferred Module Scope)

| Domain               | Model                   | PG Table                   | Live Rows | RLS Policy                                  | Active Runtime Callers & Blockers                                                                                                                                                            |
| :------------------- | :---------------------- | :------------------------- | :-------: | :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customers/CRM        | `Customer`              | `customers`                |  **63**   | `tenant_isolation_customers`                | `CustomersModule` (intentionally retained in Step 8); incoming FKs from `dining_sessions.customer_id` (**13 non-null rows**) and `bills.customer_id` (**1 non-null row**).                   |
| Customers/CRM        | `Coupon`                | `coupons`                  |  **33**   | `tenant_isolation_coupons`                  | `CustomersModule`; incoming FK `bills.coupon_id` (0 non-null rows).                                                                                                                          |
| Customers/CRM        | `CustomerFeedback`      | `customer_feedbacks`       |  **21**   | `tenant_isolation_customer_feedbacks`       | `CustomersModule` (`PublicFeedbackController`).                                                                                                                                              |
| Customers/CRM        | `CustomerLoyaltyLedger` | `customer_loyalty_ledgers` |   **1**   | `tenant_isolation_customer_loyalty_ledgers` | `CustomersModule`.                                                                                                                                                                           |
| Customers/CRM        | `LoyaltyProgramConfig`  | `loyalty_program_configs`  |   **1**   | `tenant_isolation_loyalty_program_configs`  | `CustomersModule`.                                                                                                                                                                           |
| Customers/CRM        | `CouponRedemption`      | `coupon_redemptions`       |   **0**   | `tenant_isolation_coupon_redemptions`       | `CustomersModule` (decoupled from `ReportsService` in Step 6).                                                                                                                               |
| Printers             | `PrinterDevice`         | `printer_devices`          |   **0**   | `tenant_isolation_printer_devices`          | Still queried by `OfflineSyncService.getBootstrapSnapshot` (`apps/api/src/modules/sync/offline-sync.service.ts:79`). Once decoupled from `OfflineSyncService`, becomes **`SAFE TO REMOVE`**. |
| Kitchen Sub-Feature  | `FoodWasteLog`          | `food_waste_logs`          |   **0**   | `tenant_isolation_food_waste_logs`          | Still referenced by `FoodWasteService` inside `KitchenModule` (and `manager_approvals` FK). Evaluate whether to retire `FoodWasteService` before dropping.                                   |
| Ordering Sub-Feature | `DailyTokenSequence`    | `daily_token_sequences`    |   **3**   | `tenant_isolation_daily_token_sequences`    | Still referenced by `DailyTokenService` / `CounterTakeawayService` inside `OrderingModule`. Preserve unless counter takeaway tokens are explicitly retired.                                  |

---

## 2. Cross-Domain Columns on Preserved V1 Tables (Live Non-Null Audit)

| V1 Table           | Cross-Domain Column        |              Non-Empty Rows in Live DB              | Recommendation                                                                                        |
| :----------------- | :------------------------- | :-------------------------------------------------: | :---------------------------------------------------------------------------------------------------- |
| `bills`            | `customer_id`              |                        **1**                        | **PRESERVE** (historical snapshot + `CustomersModule` retained)                                       |
| `bills`            | `coupon_id`                |                          0                          | **PRESERVE** until `CustomersModule` retirement                                                       |
| `bills`            | `coupon_discount_paise`    |                          0                          | **PRESERVE** (read by `ReportsService` snapshots)                                                     |
| `bills`            | `loyalty_discount_paise`   |                          0                          | **PRESERVE** (historical bill DTO snapshot)                                                           |
| `bills`            | `loyalty_points_earned`    |                        **1**                        | **PRESERVE** (non-zero historical billing snapshot)                                                   |
| `bills`            | `loyalty_points_redeemed`  |                          0                          | **PRESERVE** (historical bill DTO snapshot)                                                           |
| `dining_sessions`  | `customer_id`              |                       **13**                        | **PRESERVE** (non-zero historical FK to `customers`)                                                  |
| `payment_attempts` | `drawer_session_id`        |                        **4**                        | **PRESERVE** until `cash_drawer_sessions` archived; already written as `null` for all new V1 payments |
| `outlet_settings`  | `service_requests_enabled` |            N/A (boolean default `true`)             | **NEEDS INVESTIGATION** — still serialized by `TenancyService` and `TablesService`                    |
| `orders`           | `channel`                  | **189** (non-`DINE_IN` enum values e.g. `POS`/`QR`) | **PRESERVE FOR V1** — actively used by `OrderingService`                                              |

---

## 3. SQL-Managed Partial Indexes & Critical RLS Drift Finding

All 10 live PostgreSQL partial indexes were inspected:

| Table                  | Index Name                            | Live PostgreSQL Definition                                                                                 | Status                                                                                   |
| :--------------------- | :------------------------------------ | :--------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| `bills`                | `uq_active_bill_per_session`          | `UNIQUE (tenant_id, session_id) WHERE (status <> 'VOID' AND parent_bill_id IS NULL)`                       | **PRESERVE FOR V1** (Step 5A fix)                                                        |
| `bills`                | `bills_tenant_id_parent_bill_id_idx`  | `(tenant_id, parent_bill_id) WHERE (parent_bill_id IS NOT NULL)`                                           | **PRESERVE FOR V1** (split bills)                                                        |
| `dining_sessions`      | `uq_active_session_per_table`         | `UNIQUE (tenant_id, table_id) WHERE (status <> 'CLOSED')`                                                  | **PRESERVE FOR V1**                                                                      |
| `orders`               | `idx_orders_kds_active`               | `(tenant_id, outlet_id, kitchen_status, created_at) WHERE (kitchen_status IN ('NEW','PREPARING','READY'))` | **PRESERVE FOR V1** (KDS hot path)                                                       |
| `orders`               | `idx_orders_kds_unacked`              | `(tenant_id, outlet_id, created_at) WHERE (kitchen_status = 'NEW' AND acknowledged_at IS NULL)`            | **PRESERVE FOR V1** (KDS alerts)                                                         |
| `outbox_events`        | `idx_outbox_pending`                  | `(available_at, created_at) WHERE (status = 'PENDING')`                                                    | **PRESERVE FOR V1** (Outbox relay)                                                       |
| `payment_attempts`     | `idx_payment_attempts_pending`        | `(created_at) WHERE (status IN ('INITIATED','PENDING'))`                                                   | **PRESERVE FOR V1**                                                                      |
| `roles`                | `uq_system_role_code`                 | `UNIQUE (code) WHERE (tenant_id IS NULL)`                                                                  | **PRESERVE FOR V1**                                                                      |
| `table_qr_tokens`      | `uq_active_qr_per_table`              | `UNIQUE (table_id) WHERE (is_active = true AND revoked_at IS NULL)`                                        | **PRESERVE FOR V1**                                                                      |
| `cash_drawer_sessions` | `uq_active_drawer_session_per_outlet` | `UNIQUE (tenant_id, outlet_id) WHERE (status = 'OPEN')`                                                    | **PRESERVE HISTORICAL DATA** (drop only if `cash_drawer_sessions` is archived & dropped) |

> [!CAUTION]
> **Critical Drift Found in `prisma/rls-policies.sql` (Lines 55–57):**
> `prisma/rls-policies.sql` still defines `uq_active_bill_per_session` as `WHERE status <> 'VOID'` (missing `AND parent_bill_id IS NULL`). While the live database already has the corrected Step 5A predicate from migration `20261210000000_fix_split_bill_active_session_index`, re-running `prisma/rls-policies.sql` on a fresh database would recreate the broken split-bill index. **Fix `prisma/rls-policies.sql` in Step 9 execution.**

---

## 4. Exact Proposed Removal List & Safe Execution Order (Wave 1 vs. Deferred Waves)

### Wave 1 — Immediate Safe Removal (21 Empty Tables + 14 Exclusive Enums)

All 21 tables have **0 rows**, **0 runtime callers**, and **0 incoming FKs from V1 tables**.

**Required Foreign-Key Drop Order (Strict Child-Before-Parent):**

1. **MultiStore / Central Kitchen / Franchise (5 tables):**
   `central_kitchen_indent_items` → `central_kitchen_indents` → `production_batches` → `outlet_menu_overrides` → `franchise_settlements`
2. **Recipes (4 tables):**
   `recipe_items` → `recipe_histories` → `order_stock_deductions` → `recipes`
3. **Inventory (6 tables):**
   `stock_transfer_items` → `stock_transfers` → `stock_movements` → `outlet_stocks` → `inventory_items` → `inventory_categories`
4. **Reservations & Waitlist (2 tables):**
   `reservations`, `waitlist_entries`
5. **Sales Channels (1 table):**
   `channel_integrations`
6. **Communication / WhatsApp (3 tables):**
   `communication_logs`, `communication_configs`, `customer_consents`

**14 Exclusive Enums Safe to Drop in Wave 1:**
`InventoryUnit`, `StockMovementType`, `StockTransferStatus`, `StockDeductionStatus`, `CommunicationChannel`, `CommunicationType`, `CommunicationStatus`, `CommunicationProviderType`, `ReservationStatus`, `ReservationSource`, `WaitlistStatus`, `IndentStatus`, `ProductionBatchStatus`, `FranchiseSettlementStatus`.

**Shared Enums to Preserve in Wave 1 (still referenced by V1 tables):**
`OrderChannel` (`Order`), `OutletType` (`Outlet`), `FranchiseModel` (`Outlet`).

**Synchronized Code/Config Updates Required Alongside Wave 1 Migration:**

1. Remove the 21 models, 14 enums, and back-relation fields on `Tenant`, `Outlet`, `User`, `MenuItem`, `Order`, `RestaurantTable`, and `Customer` from `prisma/schema.prisma`.
2. Create a single forward-only Prisma migration (do NOT edit any of the 29 historical migrations).
3. Remove the 21 table names from `strict_tenant_tables` in `prisma/rls-policies.sql` AND fix `uq_active_bill_per_session` in `prisma/rls-policies.sql` to include `AND parent_bill_id IS NULL`.
4. Remove the 21 model names from `TENANT_SCOPED_MODELS` in `packages/database/src/tenant-guard.ts`.
5. Run `prisma generate` and verify full API Jest, PostgreSQL RLS (`test:rls`), typecheck, lint, Web build, and live E2E.

### Wave 2 — Optional Follow-Up After Single-Line Decoupling (1 Empty Table)

- Decouple `tx.printerDevice.findMany` from `apps/api/src/modules/sync/offline-sync.service.ts:79` (return `printers: []` or remove field), then drop `printer_devices` (`0` rows) + enums `PrinterConnectionType`, `PaperWidth`, `PrinterStation`.

### Wave 3 — Deferred Archive-First / Module-Retirement Candidates (12 Tables)

- **Archive before drop (4 tables with live rows):** `cash_movements` (6) → `z_reports` (3) → `cash_drawer_sessions` (3, after nullifying or archiving 4 `payment_attempts.drawer_session_id` links) and `service_requests` (7).
- **Requires explicit product decision before removal (8 tables):** `CustomersModule` (6 tables: `customers` [63], `coupons` [33], `customer_feedbacks` [21], `customer_loyalty_ledgers` [1], `loyalty_program_configs` [1], `coupon_redemptions` [0]), `food_waste_logs` (0), and `daily_token_sequences` (3).

---

## 5. Risks & Mitigations

| Risk                                                                                                                                                                                                  |  Severity  | Mitigation                                                                                                                                         |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------: | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dropping `cash_drawer_sessions` or `customers` without archiving destroys live historical rows (`3` drawer sessions, `4` payment FK links, `63` customers, `13` dining-session links, `1` bill link). |  **HIGH**  | Exclude all non-empty tables from Wave 1; require explicit archive/export approval for Wave 3.                                                     |
| Editing historical migration files breaks Prisma `_prisma_migrations` checksum validation.                                                                                                            |  **HIGH**  | Never edit existing 29 migrations; use a single forward-only migration for Wave 1.                                                                 |
| `packages/database/src/tenant-guard.ts` or `prisma/rls-policies.sql` drifting out of sync with dropped tables.                                                                                        | **MEDIUM** | Update `tenant-guard.ts` and `rls-policies.sql` in the same PR/step as the Wave 1 migration and verify with `pnpm --filter @autonex/api test:rls`. |
| `prisma/rls-policies.sql` line 55–57 still has pre-Step-5A `uq_active_bill_per_session` definition.                                                                                                   | **MEDIUM** | Align `rls-policies.sql` with `WHERE status <> 'VOID' AND parent_bill_id IS NULL` during Step 9 execution.                                         |
| Dropping `OrderChannel`, `OutletType`, or `FranchiseModel` enums would break `orders` or `outlets`.                                                                                                   |  **HIGH**  | Explicitly retain all 3 enums in Wave 1.                                                                                                           |

---

## 6. V1 Preservation Checklist

Before and after any Step 9 execution migration, verify all of the following remain 100% intact:

- [ ] All **39 `PRESERVE FOR V1` tables** and their live rows are untouched.
- [ ] All **9 V1 partial indexes** (`uq_active_bill_per_session`, `bills_tenant_id_parent_bill_id_idx`, `uq_active_session_per_table`, `idx_orders_kds_active`, `idx_orders_kds_unacked`, `idx_outbox_pending`, `idx_payment_attempts_pending`, `uq_system_role_code`, `uq_active_qr_per_table`) exist with exact predicates.
- [ ] All V1 billing snapshots (`bills`, `bill_lines`, `payment_attempts`, `payment_allocations`, `refunds`, `audit_logs`), dining sessions (`dining_sessions`, `session_guests`), orders (`orders`, `order_items`, `order_events`, `outbox_events`), subscriptions (`plans`, `subscriptions`, `subscription_invoices`), and offline sync remain functional.
- [ ] PostgreSQL RLS (`ENABLE` + `FORCE ROW LEVEL SECURITY`) remains enforced on every retained tenant-scoped table and passes `pnpm --filter @autonex/api test:rls`.
- [ ] Full API Jest suite, API/Web typecheck & lint, Web production build, and live Playwright billing E2E pass with zero regressions.
