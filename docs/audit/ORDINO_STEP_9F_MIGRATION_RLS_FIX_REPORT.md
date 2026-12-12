# ORDINO — Step 9F: Fresh Database Schema & RLS Deployment Fix Report

**Date:** 2026-12-10
**Source of Truth:** `docs/audit/ORDINO_STEP_9E_FRESH_MIGRATION_REPORT.md`
**Scope:** Resolve both Step 9E fresh-database parity blockers (`SubscriptionStatus` enum drift and 19 tenant-scoped tables missing RLS policies under `prisma migrate deploy` alone) using strictly forward-only, idempotent Prisma migrations. Zero edits to historical migrations, application source code, production DB, or Git.

---

## Verification Scorecard

|  #  | Check                                                                     |         Verdict         | Verified Evidence                                                                                                                                                                                                                                                                                                                                                                                                              |
| :-: | :------------------------------------------------------------------------ | :---------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | Fresh Database Migration Deployment (`autonex_scratch_9f_fresh`)          |        **PASS**         | `32 / 32` migrations applied cleanly from scratch (`applied_steps_count = 1` on every migration); `prisma migrate status` reports `Database schema is up to date!`.                                                                                                                                                                                                                                                            |
|  2  | Prisma Schema Validation                                                  |        **PASS**         | `npx prisma validate --schema=prisma/schema.prisma` exited `0` (`The schema at prisma\schema.prisma is valid`).                                                                                                                                                                                                                                                                                                                |
|  3  | `SubscriptionStatus` Enum Parity                                          |        **PASS**         | Both dev `autonex` and fresh `autonex_scratch_9f_fresh` have identical 7-value enum: `{TRIAL, ACTIVE, GRACE, EXPIRED, SUSPENDED, PAST_DUE, CANCELLED}` (`0` enum diffs across all `45` enums).                                                                                                                                                                                                                                 |
|  4  | All 47 RLS Policies & `FORCE RLS` (Automatic via `prisma migrate deploy`) |        **PASS**         | Fresh `autonex_scratch_9f_fresh` received all **`47` RLS policies** across **`46` `FORCE ROW LEVEL SECURITY` tables** automatically from `prisma migrate deploy` **without** running `prisma/rls-policies.sql` manually (`0` policy diffs vs `autonex`). Re-running `prisma/rls-policies.sql` confirmed idempotency (`47` policies, `0` errors).                                                                               |
|  5  | Live PostgreSQL RLS Integration Tests (`test:rls`)                        |        **PASS**         | Passed **`2/2` suites, `14/14` tests** on **both** fresh `autonex_scratch_9f_fresh` (before `rls-policies.sql`) and dev `autonex`.                                                                                                                                                                                                                                                                                             |
|  6  | Step 5A Partial Unique Index (`uq_active_bill_per_session`)               |        **PASS**         | Identical on fresh `autonex_scratch_9f_fresh` and dev `autonex`: `WHERE ((status <> 'VOID'::"BillStatus") AND (parent_bill_id IS NULL))`.                                                                                                                                                                                                                                                                                      |
|  7  | API Jest Suite                                                            |        **PASS**         | **`30/30` suites, `219/219` tests passed**.                                                                                                                                                                                                                                                                                                                                                                                    |
|  8  | API Typecheck & Lint                                                      |        **PASS**         | Exit `0` (**`0` errors**; 163 pre-existing `no-explicit-any` warnings).                                                                                                                                                                                                                                                                                                                                                        |
|  9  | Web Typecheck & Lint                                                      |        **PASS**         | Exit `0` (**`0` errors**; 12 pre-existing `no-explicit-any` warnings).                                                                                                                                                                                                                                                                                                                                                         |
| 10  | Live Playwright Billing E2E (`e2e/billing-live.spec.ts`)                  | **NEEDS INVESTIGATION** | Split API returned HTTP `201` with 2 valid child bills summing to parent total, and UI rendered `Generated split sub-bills (2)` with Share #1 / Share #2 buttons, but line `190` hit a pre-existing frontend selection race where `bill-itemised-table` stayed on parent `INV-202612-00069` instead of auto-selecting Share #1 `INV-202612-00070`. Unrelated to Step 9F migrations; no UI code was modified per Step 9F scope. |
| 11  | Original Dev `autonex` Data Integrity                                     |        **PASS**         | All `53` tables, `47` RLS policies, `148` FKs, `10` partial indexes, and all V1/historical/investigation rows intact (`tenants=80`, `outlets=85`, `users=180`, `subscriptions=75`, `cash_drawer_sessions=3`, `service_requests=7`, `customers=63`, `coupons=33`).                                                                                                                                                              |

---

## 1. Root Cause Analysis & Migrations Created

### Issue 1 — `SubscriptionStatus` Enum Drift

- **Cause:** `PAST_DUE` and `CANCELLED` were added to `prisma/schema.prisma` and dev `autonex` without a corresponding migration.
- **Fix Created:** `prisma/migrations/20261210155000_step9f_subscription_status_enum_parity/migration.sql`
  - Executes `ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PAST_DUE';` and `ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';`.
  - Safe and idempotent on both fresh databases and existing databases (preserves all `75` existing subscription rows).

### Issue 2 — 19 Tenant-Scoped Tables Missing RLS Under `prisma migrate deploy`

- **Cause:** Earlier migrations (`phase6_billing_and_payments`, `cash_drawer_and_z_report`, `customer_management_and_loyalty`, `phase1_core_pos_engine`, `phase3_offline_and_printers`) relied on out-of-band execution of `prisma/rls-policies.sql` instead of enabling RLS inside Prisma migrations.
- **Fix Created:** `prisma/migrations/20261210155100_step9f_rls_policies_parity/migration.sql`
  - Grants `USAGE`/`SELECT, INSERT, UPDATE, DELETE` on schema `public` tables and sequences to `autonex_app` and `autonex_admin`.
  - Idempotently runs `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, `DROP POLICY IF EXISTS`, and `CREATE POLICY` for all 18 strict `tenant_id` tables (`bills`, `bill_lines`, `payment_attempts`, `payment_allocations`, `refunds`, `cash_drawer_sessions`, `cash_movements`, `z_reports`, `customers`, `customer_loyalty_ledgers`, `loyalty_program_configs`, `coupons`, `coupon_redemptions`, `customer_feedbacks`, `daily_token_sequences`, `manager_approvals`, `food_waste_logs`, `printer_devices`) plus the nullable-`tenant_id` policy for `webhook_events`.

---

## 2. Full Parity Comparison (`autonex` vs. Fresh `autonex_scratch_9f_fresh`)

| Catalog Metric      | Dev (`autonex`) | Fresh (`autonex_scratch_9f_fresh`) |                   Diff                   |
| :------------------ | :-------------: | :--------------------------------: | :--------------------------------------: |
| `public` Tables     |       53        |               **53**               |                  **0**                   |
| Columns             |       744       |              **744**               |                  **0**                   |
| Enum Types & Labels |       45        |               **45**               |                  **0**                   |
| Foreign Keys        |       148       |              **148**               |                  **0**                   |
| RLS Policies        |       47        |               **47**               |                  **0**                   |
| `FORCE RLS` Tables  |       46        |               **46**               |                  **0**                   |
| Partial Indexes     |       10        |               **10**               |                  **0**                   |
| Indexes             |       170       |              **170**               | 3 cosmetic 63-byte truncation names only |

---

## 3. Databases Applied & Cleanup

- **`autonex_scratch_9f_fresh`** (new repeatability scratch DB): Applied all `32/32` migrations from empty DB, passed `14/14` live RLS tests without manual `rls-policies.sql`, verified idempotent `rls-policies.sql` re-run, and **dropped cleanly**.
- **`autonex_scratch_9e_fresh`** (preserved from Step 9E): Upgraded cleanly from `30 → 32` migrations and **dropped cleanly**.
- **`autonex`** (development DB): Upgraded cleanly from `30 → 32` migrations; verified `Database schema is up to date!` and 100% data preservation.
- **Production DB:** Never accessed or modified.
