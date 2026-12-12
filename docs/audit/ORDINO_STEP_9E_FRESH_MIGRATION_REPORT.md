# ORDINO — Step 9E: Fresh Database Migration Reproducibility Report

**Date:** 2026-12-10
**Verdict:** **NEEDS INVESTIGATION** _(All 30 migrations replay cleanly and 14/14 RLS tests pass after `rls-policies.sql`, but a genuine `SubscriptionStatus` enum drift and 19 migration-uncovered RLS policies prevent 100% migration-only schema parity.)_
**Temporary Database Used:** `autonex_scratch_9e_fresh` (distinct from Step 9D's `autonex_scratch_9d_restore`; **preserved** on `localhost:5432` for inspection per Step 9E Rule #12 due to the `SubscriptionStatus` enum parity gap).
**Original Database Status:** `autonex` was never written to or altered. Production was never accessed.

---

## 1. Fresh Migration Deployment Execution

- **Database Created:** Empty PostgreSQL database `autonex_scratch_9e_fresh` on `localhost:5432`.
- **Command:** `npx prisma migrate deploy --schema=prisma/schema.prisma` (with `DATABASE_URL`, `DATABASE_MIGRATION_URL`, and `DATABASE_ADMIN_URL` overridden in-shell to `autonex_scratch_9e_fresh`; no edits to `.env`, migrations, or `_prisma_migrations`).
- **Result:** **30 / 30 migrations applied cleanly** in repository order with exit code **`0`** and `applied_steps_count = 1` on every migration.
- **Post-Deploy Status (`npx prisma migrate status`):** `30 migrations found in prisma/migrations — Database schema is up to date!`.

### Investigation of the 5 Historical Migrations (`applied_steps_count = 0` on `autonex`)

All 5 migrations that previously required manual `--applied` resolution on `autonex` replayed cleanly from scratch on `autonex_scratch_9e_fresh`:

1. `20261122000000_phase1_core_pos_engine` — **Applied cleanly** (`applied_steps_count = 1`).
2. `20261124000200_phase4c_reservations_and_waitlist` — **Applied cleanly** (`applied_steps_count = 1`).
3. `20261124000300_phase6_multi_store_central_kitchen_and_franchise` — **Applied cleanly** (`applied_steps_count = 1`).
4. `20261128000000_phase1_step2_rls_hardening` — **Applied cleanly** (`applied_steps_count = 1`).
5. `20261210000000_fix_split_bill_active_session_index` — **Applied cleanly** (`applied_steps_count = 1`).

**Conclusion on the 5 Historical Migrations:** Their SQL is **100% reproducible on a fresh database**; manual resolution on `autonex` was only needed because earlier dev phases had pushed DDL outside `prisma migrate deploy`.

---

## 2. Schema Comparison: `autonex_scratch_9e_fresh` vs. Dev `autonex`

### A. Immediately After `prisma migrate deploy` Alone

| Catalog Object                         | Dev (`autonex`) | Fresh (`autonex_scratch_9e_fresh`) |                                       Parity Status                                       |
| :------------------------------------- | :-------------: | :--------------------------------: | :---------------------------------------------------------------------------------------: |
| `public` Tables                        |       53        |               **53**               |                                **Exact Match** (`0` diff)                                 |
| Columns (`information_schema.columns`) |       744       |              **744**               |                                **Exact Match** (`0` diff)                                 |
| Foreign Keys (`pg_constraint`)         |       148       |              **148**               |                                **Exact Match** (`0` diff)                                 |
| Indexes (`pg_indexes`)                 |       170       |              **170**               |                Functional match (3 cosmetic 63-byte name truncation diffs)                |
| Partial Indexes (`WHERE`)              |       10        |               **10**               |                 **Exact Match** (`uq_active_bill_per_session` identical)                  |
| Enum Types (`pg_type`)                 |       45        |               **45**               |                     **DRIFT on `SubscriptionStatus`** (see Finding 1)                     |
| RLS Policies (`pg_policies`)           |       47        |               **28**               | **DRIFT: 19 policies missing** until `prisma/rls-policies.sql` is applied (see Finding 2) |

### B. Step 5A Partial Unique Index Verification

- **`autonex_scratch_9e_fresh`:** `CREATE UNIQUE INDEX uq_active_bill_per_session ON public.bills USING btree (tenant_id, session_id) WHERE ((status <> 'VOID'::"BillStatus") AND (parent_bill_id IS NULL))`
- **Dev `autonex`:** Identical predicate and index definition.

---

## 3. Genuine Fresh-Database Drift Findings (Blockers)

### Blocker 1 (HIGH) — `SubscriptionStatus` Enum Missing `PAST_DUE` and `CANCELLED` in Migrations

- **Dev `autonex` & `prisma/schema.prisma`:** `[TRIAL, ACTIVE, GRACE, EXPIRED, SUSPENDED, PAST_DUE, CANCELLED]` (7 values).
- **Fresh `autonex_scratch_9e_fresh`:** `[TRIAL, ACTIVE, GRACE, EXPIRED, SUSPENDED]` (5 values).
- **Root Cause:** `PAST_DUE` and `CANCELLED` were added to `prisma/schema.prisma` (and applied to `autonex` via `db push` or manual SQL) without a corresponding forward-only Prisma migration.
- **Impact:** On a fresh database, any subscription transition to `PAST_DUE` or `CANCELLED` will fail with a PostgreSQL invalid enum value error.
- **Recommended Fix (Future Step):** Add a new forward-only migration with `ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PAST_DUE';` and `ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';`.

### Blocker 2 (HIGH) — 19 Tenant-Scoped Tables Lack RLS Policies Under `prisma migrate deploy` Alone

- `prisma migrate deploy` creates only `28` RLS policies (`27` FORCE-RLS tables).
- The remaining `19` tenant-scoped tables — including critical V1 financial tables **`bills`, `bill_lines`, `payment_attempts`, `payment_allocations`, `refunds`, `webhook_events`, `manager_approvals`**, plus `customers`, `coupons`, `coupon_redemptions`, `customer_feedbacks`, `customer_loyalty_ledgers`, `loyalty_program_configs`, `cash_drawer_sessions`, `cash_movements`, `z_reports`, `daily_token_sequences`, `food_waste_logs`, and `printer_devices` — receive RLS policies **only** when `prisma/rls-policies.sql` is executed post-migration.
- **Recommended Fix (Future Step):** Codify all 19 missing RLS policies in a forward-only Prisma migration (and keep `prisma/rls-policies.sql` as an idempotent verification/bootstrap script) so fresh deployments cannot accidentally launch with unprotected billing/payment tables.

### Minor / Cosmetic Finding — 3 Long Auto-Generated Index Names

- Three multi-column indexes (`cash_movements`, `customer_loyalty_ledgers`, `manager_approvals`) have identical table, column list, and uniqueness, differing only in PostgreSQL's 63-byte auto-truncation suffix (`_create_idx` vs `_created__i`, `_tran_key` vs `_trans_ke`, `_created_a_idx` vs `_created_at_id`). Zero functional impact.

---

## 4. Post-`rls-policies.sql` Live RLS Test Verification on `autonex_scratch_9e_fresh`

1. Executed `psql --set=ON_ERROR_STOP=1 -f prisma/rls-policies.sql` against `autonex_scratch_9e_fresh` → exited **`0`**; live policy count rose from `28` to **`47`** (exact match to `autonex`).
2. Executed `pnpm --filter @autonex/api test:rls` against `autonex_scratch_9e_fresh` (env overrides only) → **`2/2` suites, `14/14` tests PASSED** (`rls-integration.rls-spec.ts` + `split-bill-constraint.rls-spec.ts`).

---

## 5. Scratch Database Disposition

- Per Step 9E Rule #12, **`autonex_scratch_9e_fresh` has been preserved** (not dropped) so the `SubscriptionStatus` enum drift can be inspected before authoring the follow-up forward-only migration.
- Original development database `autonex` remains completely untouched.
