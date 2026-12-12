# ORDINO — Step 5A: Split-Bill Database Constraint Fix Report

Date: 2026-12-10
Scope: Fix PostgreSQL partial unique index `uq_active_bill_per_session` so a dining session enforces one active parent bill (`parent_bill_id IS NULL`) while permitting multiple active split child bills (`parent_bill_id IS NOT NULL`) created by equal-split and item-split operations.

---

## 1. Migration Summary

- **New Forward-Only Migration:** `prisma/migrations/20261210000000_fix_split_bill_active_session_index/migration.sql`
- **Original Applied Migration Preserved Untouched:** `prisma/migrations/20261111000500_phase6_billing_and_payments/migration.sql`
- **Data Safety Pre-Check:**
  - Live database inspection prior to migration confirmed `12` total rows in `bills` (`12` active parent bills, `0` child bills, `0` duplicate active parent bills).
  - The migration executes a `DO $$ ... $$` guard block that counts duplicate `(tenant_id, session_id)` rows matching `status <> 'VOID' AND parent_bill_id IS NULL` and aborts with `RAISE EXCEPTION` if any duplicates exist, without silently deleting or modifying business data.
- **Applied Status:** Executed against live development PostgreSQL (`autonex`) via `prisma db execute` and recorded in `_prisma_migrations` via `prisma migrate resolve --applied 20261210000000_fix_split_bill_active_session_index` (avoiding unrelated pre-existing unrecorded migrations whose tables `reservations` and `central_kitchen_indents` already existed in `public`).

---

## 2. Exact Before / After Index Predicates

### Before (Verified in both `20261111000500_phase6_billing_and_payments/migration.sql` and live `pg_indexes`)

```sql
CREATE UNIQUE INDEX uq_active_bill_per_session
  ON public.bills USING btree (tenant_id, session_id)
  WHERE (status <> 'VOID'::"BillStatus");
```

### After (Verified in live `pg_indexes` after applying `20261210000000_fix_split_bill_active_session_index`)

```sql
CREATE UNIQUE INDEX uq_active_bill_per_session
  ON public.bills USING btree (tenant_id, session_id)
  WHERE ((status <> 'VOID'::"BillStatus") AND (parent_bill_id IS NULL));
```

### Supporting Partial Index Added

```sql
CREATE INDEX bills_tenant_id_parent_bill_id_idx
  ON public.bills USING btree (tenant_id, parent_bill_id)
  WHERE (parent_bill_id IS NOT NULL);
```

---

## 3. Dependent Queries & Supporting Fixes

1. **Parent-Bill Session Lookups Aligned to `parentBillId: null`:**
   - `apps/api/src/modules/billing/billing.service.ts` (`consolidateBillTx`, `getCustomerBill`, `getBillBySession`) — added `parentBillId: null` so session-level bill resolution deterministically targets the unique parent bill rather than an arbitrary split child bill.
   - `apps/api/src/modules/ordering/ordering.service.ts` (`listFloorSessionTables`, `getCustomerSessionState`) — added `parentBillId: null` so floor and customer `activeBill` summaries remain anchored to the parent bill.
2. **Split Guard & Audit FK Integrity (`SplitBillService` + `BillingController`):**
   - `apps/api/src/modules/billing/split-bill.service.ts`:
     - Added `if (foundBill.parentBillId)` check to `itemSplitBill` (matching `equalSplitBill`) and prevented re-splitting an already-split parent bill (`foundBill.splitType !== SplitType.NONE`).
     - Accepted `actorUserId` and `actorRole` (defaulting safely to `staffMembershipId`/`'STAFF'` for legacy test callers) so `audit_logs.actor_user_id` satisfies its foreign key constraint to `users.id` (`audit_logs_actor_user_id_fkey`) under live PostgreSQL.
   - `apps/api/src/modules/billing/billing.controller.ts` — passed `actorUserId: principal.userId` and `actorRole: principal.role` into `equalSplitBill` and `itemSplitBill`.
3. **Schema Documentation:**
   - `prisma/schema.prisma` — documented the SQL-managed partial unique index `uq_active_bill_per_session` (`WHERE status <> 'VOID' AND parent_bill_id IS NULL`) on `model Bill`. Verified with `pnpm db:validate`.

---

## 4. Test & Verification Evidence

### Backend Unit Regression Tests

- Command: `pnpm --filter @autonex/api test -- test/split-billing.spec.ts test/billing.service.spec.ts test/ordering.service.spec.ts test/payments.service.spec.ts`
- Result: **4/4 suites passed, 33/33 tests passed** (`0` failures, `0` skipped).
- New coverage in `apps/api/test/split-billing.spec.ts`:
  - Rejects item-splitting a child bill and re-splitting an already-split parent bill.
  - Verifies `SplitBillService` runs inside `runInTenantTx(..., tenantId)` and records `actorUserId`/`actorRole`.

### Live PostgreSQL + RLS Regression Tests

- File: `apps/api/test/split-bill-constraint.rls-spec.ts`
- Command: `pnpm --filter @autonex/api test:rls`
- Result: **2/2 suites passed (`rls-integration.rls-spec.ts` + `split-bill-constraint.rls-spec.ts`), 14/14 tests passed** (`0` failures, `0` skipped).
- Proven against real PostgreSQL with the non-superuser `autonex_app` RLS role:
  1. `pg_indexes` confirms `uq_active_bill_per_session` predicate `(status <> 'VOID'::"BillStatus") AND (parent_bill_id IS NULL)`.
  2. Duplicate active parent bill creation (`parentBillId: null`) fails with `P2002` both before and after splitting.
  3. `equalSplitBill` creates 3 active `OPEN` child bills sharing the same `sessionId` with exact total sum (`84000` paise) while preserving 1 unique active parent bill.
  4. `itemSplitBill` creates 2 active `OPEN` child bills linked to real `order_items.id` records (`31500 + 21000 = 52500` paise).
  5. Cross-tenant (`Tenant B -> Tenant A`) and cross-outlet (`Outlet A2 -> Outlet A1`) split calls throw `NotFoundException`, and `Tenant B` sees `0` of `Tenant A`'s parent or split child bills under `runInTenantTx`.

### Frontend Unit Tests

- Command: `pnpm exec tsx --test apps/web/src/features/billing/lib/billing-helpers.test.ts`
- Result: **8/8 tests passed**.

### Live Browser E2E Verification (`apps/web/e2e/billing-live.spec.ts`)

- Command: `$env:PLAYWRIGHT_BASE_URL='http://localhost:3000'; pnpm --filter @autonex/web exec playwright test e2e/billing-live.spec.ts`
- Result: **1/1 passed (`15.2s`)** against live Next.js + NestJS API + PostgreSQL.
- Verified behaviors:
  - `POST /api/v1/billing/bills/:id/split/equal` strictly asserted to return HTTP `200`/`201` (HTTP `409` removed from expected statuses).
  - Verified `splitJson.parentBillId === parentBill.id`, `splitJson.childBills.length === 2`, and `sum(childBills.totalPaise) === parentBill.totalPaise`.
  - Verified `Generated Split Sub-Bills (2)` banner renders `Share #1` and `Share #2` buttons and auto-loads `Share #1`.
  - Settled `Share #1` with partial `UPI_MANUAL` (`₹10`, `UTR-LIVE-STEP5-01`) + remaining `CASH` (`PAID` + `ReceiptModal` verification).
  - Switched to `Share #2` and settled with `CARD` (`RRN-STEP5A-02` -> `PAID`).
  - Selected parent bill and verified `Audit Trail` displays `BILL_SPLIT_EQUAL`, `BILL_DISCOUNT_APPLIED`, and `BILL_GENERATED`.
  - Verified outlet switcher isolation and zero mock strings (`BILL-0042`, `Vikram Mehta`, `07AAAAA0000A1Z5`).

### Typecheck, Lint, Schema Validation & Formatting

- `pnpm db:validate`: exited `0`.
- `pnpm --filter @autonex/api typecheck`: exited `0`.
- `pnpm --filter @autonex/api lint`: exited `0` (`0` errors; `318` pre-existing `@typescript-eslint/no-explicit-any` warnings in unrelated files).
- `pnpm --filter @autonex/web typecheck`: exited `0`.
- `pnpm --filter @autonex/web lint`: exited `0` (`0` errors; `44` pre-existing `@typescript-eslint/no-explicit-any` warnings in unrelated files).
- `npx prettier --write` on all modified/created files: exited `0`.

---

## 5. Remaining Notes / Non-Blocking Observations

1. **Parent Split Bill Analytics & Settlement Semantics (Unchanged per Step 5A Constraints):**
   - Payment, refund, and settlement semantics were intentionally left unchanged. When a parent bill is split into child bills, `SplitBillService` keeps the parent bill row non-`VOID` with `splitType = EQUAL_SPLIT | ITEM_SPLIT`. Any future reporting/settlement work should decide whether parent bills with `splitType <> 'NONE'` should be excluded from gross sales aggregation in `BillingService.getBillingAnalytics` / `ReportsService` to prevent double-counting parent + child totals.
2. **Pre-existing Unrecorded Migrations in Local Dev DB:**
   - Three older migrations (`20261124000200_phase4c_reservations_and_waitlist`, `20261124000300_phase6_multi_store_central_kitchen_and_franchise`, `20261128000000_phase1_step2_rls_hardening`) remain unrecorded in `_prisma_migrations` on the local dev DB even though their tables exist; left untouched as out of scope for Step 5A.
