# ORDINO — Step 9C Post-Migration Verification Audit (Read-Only)

**Date:** 2026-12-10
**Mode:** Strictly **READ-ONLY** (Zero edits to application code, `prisma/schema.prisma`, migrations, `prisma/rls-policies.sql`, database objects, or Git state; no builds or migrations executed).
**Target Audited:** Step 9C Wave 1 Safe Database Cleanup (`prisma/migrations/20261210152000_step9c_wave1_drop_unused_tables/migration.sql` and `docs/audit/ORDINO_CLEANUP_STEP_9C_WAVE_1_REPORT.md`).

---

## Executive Scorecard

|  #  | Audit Check                                         |         Verdict         | Summary                                                                                                                                                                                                                                                              |
| :-: | :-------------------------------------------------- | :---------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | Backup File Integrity & Format                      | **NEEDS INVESTIGATION** | Plain-SQL dump exists (`2,763,613` bytes), has valid `pg_dump` header, completion trailer, `74` `CREATE TABLE`s, `74` `COPY`s, and `68` `CREATE POLICY`s — but `pg_restore --list` does not apply to plain SQL, and an isolated scratch-DB restore was not executed. |
|  2  | `_prisma_migrations` & Fresh-DB Reproducibility     | **NEEDS INVESTIGATION** | `prisma migrate status` reports `30 migrations found — Database schema is up to date!`. However, `5` historical migrations have `applied_steps_count = 0` (marked via `migrate resolve --applied`), and fresh-DB replay from scratch has **not** been proven.        |
|  3  | Step 9C Migration SQL Scope & Safety Guard          |        **PASS**         | Zero-row `DO $$` guard runs before any `DROP`; drops **only** the approved `21` policies, `21` tables, and `14` enums, with `0` extra DDL/DML.                                                                                                                       |
|  4  | Schema / Client / RLS / Guard / Service Consistency |        **PASS**         | `schema.prisma` (`52` models, `45` enums), generated `@prisma/client` (`52` models), `rls-policies.sql`, `tenant-guard.ts`, and `prisma.service.ts` are 100% aligned.                                                                                                |
|  5  | Step 5A Partial Unique Index Alignment              |        **PASS**         | Live `pg_indexes` and `prisma/rls-policies.sql` both enforce `WHERE status <> 'VOID' AND parent_bill_id IS NULL` on `uq_active_bill_per_session`.                                                                                                                    |
|  6  | Remaining Repository References                     | **NEEDS INVESTIGATION** | `0` runtime references in `apps/api/src` and `apps/web/src`, **but** `packages/database/src/database.spec.ts` still asserts 4 dropped models in `TENANT_SCOPED_MODELS` (stale package test), plus deferred shared-package/script references.                         |
|  7  | Retained Tables & Live Row Counts (Counts Only)     |        **PASS**         | All `39` V1, `4` historical, and `9` investigation tables exist (`53` total `public` tables including `_prisma_migrations`); `0` Wave 1 tables/enums remain; `0` historical data lost.                                                                               |
|  8  | Step 9C Report Accuracy & Completeness              | **NEEDS INVESTIGATION** | Core database/test results are accurate, but report omitted `packages/database` test coverage, did not flag fresh-DB reproducibility or plain-SQL restore limits, and reported pre-E2E row counts + PowerShell line count (`12,000` vs `14,625` UTF-8 lines).        |

---

## Detailed Check-by-Check Evidence

### Check 1 — Backup File Integrity & Format: **NEEDS INVESTIGATION**

- **Path:** `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\autonex_pre_step9c_backup.sql`
- **Format:** Plain SQL (`pg_dump --format=plain --no-owner`). Because it is plain SQL rather than custom/directory/tar format, `pg_restore --list` does not apply.
- **Verified Structural Integrity:**
  - Exists and non-empty: **`2,763,613` bytes** (`14,625` UTF-8 lines).
  - SHA-256: `72540faac3c1d0263af1f89bad45549d298b15c37d783dcf63014b3abe695367`.
  - Valid `pg_dump` header (`-- PostgreSQL database dump`) and valid completion trailer (`-- PostgreSQL database dump complete`).
  - Contains `74` `CREATE TABLE public.*` statements, `74` `COPY public.*` statements, and `68` `CREATE POLICY` statements (exact pre-Step-9C table and RLS counts).
- **Remaining Risk:** Structural checks pass, but actual SQL-replay recoverability into an isolated scratch database has **not** been executed. Full restore integrity cannot be claimed as proven without a scratch-DB restore test.

### Check 2 — `_prisma_migrations` & Fresh-DB Reproducibility: **NEEDS INVESTIGATION**

- **Live Status (`npx prisma migrate status`):** `30 migrations found in prisma/migrations` — `Database schema is up to date!` (exit `0`).
- **Catalog Inspection (`public._prisma_migrations`):**
  - Total rows: **`33`** (`30` active finished rows + `3` historical rolled-back rows: 2 on `20261122000000_phase1_core_pos_engine`, 1 on `20261124000200_phase4c_reservations_and_waitlist`).
  - Step 9C row (`20261210152000_step9c_wave1_drop_unused_tables`): `finished_at` non-null, `rolled_back_at = null`, `applied_steps_count = 1`.
  - **5 Migrations with `applied_steps_count = 0` (manually resolved via `--applied`):**
    1. `20261122000000_phase1_core_pos_engine` (pre-existing)
    2. `20261124000200_phase4c_reservations_and_waitlist` (resolved in Step 9C)
    3. `20261124000300_phase6_multi_store_central_kitchen_and_franchise` (resolved in Step 9C)
    4. `20261128000000_phase1_step2_rls_hardening` (resolved in Step 9C)
    5. `20261210000000_fix_split_bill_active_session_index` (pre-existing from Step 5A)
- **Why the 3 Historical Migrations Needed Manual Resolution:** Their SQL objects (`ReservationStatus`, reservations/multistore tables, RLS hardening) had been applied to `autonex` outside `prisma migrate deploy` (e.g., `prisma db push` or direct SQL) in earlier development phases, leaving them absent from `_prisma_migrations`. Running `prisma migrate deploy` in Step 9C attempted to re-run `20261124000200_phase4c_reservations_and_waitlist` and failed with `42710: type "ReservationStatus" already exists`.
- **Fresh-Database Deployment Risk:** **Not proven.** Because 5 historical migrations were marked `--applied` rather than cleanly replayed by `prisma migrate deploy`, deploying all 30 migrations onto a brand-new empty PostgreSQL database has not been tested and could expose ordering or duplicate-object errors.

### Check 3 — Step 9C Migration SQL Scope & Safety Guard: **PASS**

- Inspected `prisma/migrations/20261210152000_step9c_wave1_drop_unused_tables/migration.sql`:
  - `DO $$` zero-row guard (`RAISE EXCEPTION` if any of the 21 tables has `COUNT(*) > 0`) appears **before** the first `DROP` statement.
  - Exact destructive statements: `21` `DROP POLICY IF EXISTS`, `21` `DROP TABLE IF EXISTS` (exact Wave 1 list, strict child-before-parent order), and `14` `DROP TYPE IF EXISTS` (exact Wave 1 enum list).
  - `0` unexpected tables, `0` unexpected enum types, `0` `ALTER`/`DELETE`/`TRUNCATE`/`UPDATE` statements.

### Check 4 — Schema, Prisma Client, RLS, Tenant Guard, & PrismaService Consistency: **PASS**

- `prisma/schema.prisma`: **`52` models**, **`45` enums**.
- Generated `@prisma/client` (`Prisma.ModelName`): **`52` models** (`0` in schema not client; `0` in client not schema).
- `prisma/rls-policies.sql`: **`40`** `strict_tenant_tables` + `tenants` + `roles` (2 policies) + `4` `nullable_tenant_tables` = **`47` RLS policies** (matches live PostgreSQL `pg_policies` count of `47`); **`0`** Wave 1 tables remain.
- `packages/database/src/tenant-guard.ts`: **`0`** Wave 1 models remain in `TENANT_SCOPED_MODELS`.
- `apps/api/src/common/prisma/prisma.service.ts`: **`23`** delegating getters; **`0`** invalid/dropped getters.

### Check 5 — Step 5A Partial Unique Index Alignment: **PASS**

- **Live PostgreSQL (`pg_indexes`):**
  `CREATE UNIQUE INDEX uq_active_bill_per_session ON public.bills USING btree (tenant_id, session_id) WHERE ((status <> 'VOID'::"BillStatus") AND (parent_bill_id IS NULL))`
- **`prisma/rls-policies.sql` (Lines 55–57):**
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_active_bill_per_session ON bills (tenant_id, session_id) WHERE status <> 'VOID' AND parent_bill_id IS NULL;`
- Exact predicate alignment confirmed.

### Check 6 — Remaining References Across Repository: **NEEDS INVESTIGATION**

Scanned all `.ts`, `.tsx`, `.js`, `.cjs`, `.mjs` files (excluding `node_modules`, `.next`, `dist`, `prisma/migrations`) for the 21 removed models, 21 removed table names, and 14 removed enums:

| Repository Area                                             | Matches | Classification & Impact                                                                                                                                                                                                                                               |
| :---------------------------------------------------------- | :-----: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src`                                              |  **0**  | Clean — zero runtime references.                                                                                                                                                                                                                                      |
| `apps/web/src`                                              |  **0**  | Clean — zero runtime references.                                                                                                                                                                                                                                      |
| `apps/web/e2e`                                              |  **0**  | Clean.                                                                                                                                                                                                                                                                |
| `prisma/seed*`                                              |  **0**  | Clean.                                                                                                                                                                                                                                                                |
| `apps/api/test`                                             |  **2**  | Intentional negative assertions: `rls-integration.rls-spec.ts` (asserts 4 dropped tables are absent from `pg_class`), `step8-v1-module-isolation.spec.ts` (asserts `MenusService` does not touch `recipe`).                                                           |
| `packages/database/src/database.spec.ts`                    |  **1**  | **STALE PACKAGE TEST (Action Required):** Still asserts `ChannelIntegration`, `CentralKitchenIndent`, `ProductionBatch`, and `FranchiseSettlement` are in `TENANT_SCOPED_MODELS`. Not executed during Step 9C; will fail when `@autonex/database` tests run.          |
| `packages/shared`, `packages/types`, `packages/permissions` | **14**  | Deferred shared contract/helper files (`enums.ts`, `inventory.ts`, `recipe-costing.ts`, `communication.ts`, `reservations.ts`, `multistore-franchise.ts`, `types/src/index.ts`, `permissions/src/index.ts`, plus their unit specs). Unused by active API/Web runtime. |
| `scripts/`                                                  |  **3**  | Legacy verification scripts (`validate-complete-workflow.cjs`, `verify-phase4-security-financial.cjs`, `verify-phase6-backup-recovery.cjs`).                                                                                                                          |

### Check 7 — Retained Tables & Live Row Counts (Counts Only, Zero PII): **PASS**

- Live PostgreSQL `public` schema: **`53` tables** (`52` Prisma models + `_prisma_migrations`) and **`45` enum types**.
- Wave 1 tables still present: **`0`**. Wave 1 enums still present: **`0`**.
- **All 39 V1 tables intact:** `tenants` (80), `outlets` (85), `users` (180), `memberships` (182), `refresh_tokens` (776), `audit_logs` (1490), `tenant_settings` (75), `outlet_settings` (76), `roles` (5), `permissions` (29), `role_permissions` (80), `sessions` (556), `categories` (83), `menu_items` (163), `modifier_groups` (30), `modifier_options` (60), `restaurant_tables` (208), `table_qr_tokens` (182), `dining_sessions` (224), `session_guests` (116), `orders` (191), `order_items` (229), `order_events` (338), `outbox_events` (688), `bills` (31), `bill_lines` (114), `payment_attempts` (31), `payment_allocations` (31), `plans` (5), `subscriptions` (75), `subscription_invoices` (4), `platform_settings` (1), plus `0`-row V1 tables (`password_reset_tokens`, `invitations`, `refunds`, `webhook_events`, `support_cases`, `support_case_notes`, `manager_approvals`).
- **All 4 Historical-Data tables intact:** `cash_drawer_sessions` (3), `cash_movements` (6), `z_reports` (3), `service_requests` (7).
- **All 9 `NEEDS INVESTIGATION` tables intact:** `customers` (63), `coupons` (33), `customer_feedbacks` (21), `customer_loyalty_ledgers` (1), `loyalty_program_configs` (1), `coupon_redemptions` (0), `printer_devices` (0), `food_waste_logs` (0), `daily_token_sequences` (3).

### Check 8 — Step 9C Report Review (`ORDINO_CLEANUP_STEP_9C_WAVE_1_REPORT.md`): **NEEDS INVESTIGATION**

Four specific gaps/inaccuracies were found in `docs/audit/ORDINO_CLEANUP_STEP_9C_WAVE_1_REPORT.md`:

1. **Unrun Package Test Missed:** The report did not test `packages/database`, missing that `packages/database/src/database.spec.ts` still expects 4 dropped Wave 1 models in `TENANT_SCOPED_MODELS`.
2. **Backup Recoverability Overstated Slightly:** Described the plain-SQL dump as "recoverable" without stating that no scratch-DB restore was executed, and reported `12,000` lines (PowerShell `Measure-Object -Line`) instead of `14,625` UTF-8 lines.
3. **Fresh-DB Reproducibility Risk Omitted:** Documented `prisma migrate resolve --applied` for the 3 historical migrations but did not note the resulting untested fresh-database replay risk.
4. **Post-Migration Row Count Timing:** The report's "After Step 9C" counts (e.g., `bills=25`, `orders=189`, `dining_sessions=222`) were taken immediately post-migration _before_ the live Playwright E2E run, which subsequently added test records (`bills=31`, `orders=191`, `dining_sessions=224`).

---

## Summary of Remaining Risks & Recommended Follow-Ups

1. **Medium — Fix Stale `@autonex/database` Test:** Update `packages/database/src/database.spec.ts` to remove assertions for the 4 dropped Wave 1 models (`ChannelIntegration`, `CentralKitchenIndent`, `ProductionBatch`, `FranchiseSettlement`) and run `pnpm --filter @autonex/database test`.
2. **Medium — Validate Fresh-DB Migration Reproducibility:** Before any staging/production deployment, replay all 30 migrations (`prisma migrate deploy`) + `prisma/rls-policies.sql` against a disposable empty PostgreSQL database to verify zero duplicate-object or ordering failures.
3. **Low — Verify Backup Restore on Scratch DB:** Test restoring `autonex_pre_step9c_backup.sql` into a disposable scratch database (`psql`) if backup recoverability needs formal sign-off.
4. **Low — Shared Package & Legacy Script Cleanup:** Defer removal of unused Wave 1 enums/helpers in `packages/shared`, `packages/types`, `packages/permissions`, and `scripts/` to a dedicated shared-package cleanup step.
