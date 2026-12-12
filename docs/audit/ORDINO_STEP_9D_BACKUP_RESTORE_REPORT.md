# ORDINO — Step 9D: Backup Restore Verification Report

**Date:** 2026-12-10
**Verdict:** **PASS**
**Temporary Database Used:** `autonex_scratch_9d_restore` (created on `localhost:5432`, verified, and dropped cleanly after verification).
**Original Database Status:** `autonex` was never written to or altered. Production was never accessed.

---

## 1. Backup Artifact Integrity

| Property  | Verified Value                                                                                                       |
| :-------- | :------------------------------------------------------------------------------------------------------------------- |
| File Path | `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\autonex_pre_step9c_backup.sql` |
| Format    | Plain SQL (`pg_dump --format=plain --no-owner`, PostgreSQL 18)                                                       |
| Size      | `2,763,613` bytes (`2.64 MB`), `14,625` UTF-8 lines                                                                  |
| SHA-256   | `72540faac3c1d0263af1f89bad45549d298b15c37d783dcf63014b3abe695367`                                                   |

---

## 2. Restore Execution

- **Command:** `psql --dbname=".../autonex_scratch_9d_restore" --set=ON_ERROR_STOP=1 -f autonex_pre_step9c_backup.sql`
- **Exit Code:** **`0`** (zero SQL errors, zero aborted statements; `1,035` log lines).
- **Missing Objects / Restore Errors:** **`0`**.

---

## 3. Restored Database Verification vs. Expected Pre-Step-9C State

| Catalog / Metric                  | Expected Pre-Step-9C (`autonex`) | Restored (`autonex_scratch_9d_restore`) | Match |
| :-------------------------------- | :------------------------------: | :-------------------------------------: | :---: |
| `public` Tables                   |                74                |                 **74**                  | Exact |
| PostgreSQL Enum Types             |                59                |                 **59**                  | Exact |
| Foreign Key Constraints           |               209                |                 **209**                 | Exact |
| RLS Policies (`pg_policies`)      |                68                |                 **68**                  | Exact |
| `FORCE ROW LEVEL SECURITY` Tables |                67                |                 **67**                  | Exact |
| Partial Indexes (`pg_indexes`)    |                10                |                 **10**                  | Exact |
| `_prisma_migrations` Rows         |         28 (pre-Step-9C)         |                 **28**                  | Exact |

### Row Count Verification (Counts Only — Zero PII Exposed)

All 43 non-empty pre-Step-9C tables restored with **100% identical row counts**:

- **Core V1 Tables:** `tenants` (80), `outlets` (85), `users` (180), `memberships` (182), `refresh_tokens` (766), `audit_logs` (1,471), `tenant_settings` (75), `outlet_settings` (76), `roles` (5), `permissions` (29), `role_permissions` (80), `sessions` (546), `categories` (83), `menu_items` (163), `modifier_groups` (30), `modifier_options` (60), `restaurant_tables` (208), `table_qr_tokens` (182), `dining_sessions` (222), `session_guests` (116), `orders` (189), `order_items` (227), `order_events` (336), `outbox_events` (675), `bills` (25), `bill_lines` (94), `payment_attempts` (28), `payment_allocations` (28), `plans` (5), `subscriptions` (75), `subscription_invoices` (4), `platform_settings` (1).
- **Historical-Data Tables:** `cash_drawer_sessions` (3), `cash_movements` (6), `z_reports` (3), `service_requests` (7).
- **`NEEDS INVESTIGATION` Tables:** `customers` (63), `coupons` (33), `customer_feedbacks` (21), `customer_loyalty_ledgers` (1), `loyalty_program_configs` (1), `daily_token_sequences` (3).
- **Wave 1 Tables (21):** All 21 restored with `0` rows (matching pre-Step-9C state).

---

## 4. Cleanup

- `DROP DATABASE autonex_scratch_9d_restore;` executed cleanly after verification.
- Verified `autonex` remains present and untouched, and `autonex_scratch_9d_restore` no longer exists.
