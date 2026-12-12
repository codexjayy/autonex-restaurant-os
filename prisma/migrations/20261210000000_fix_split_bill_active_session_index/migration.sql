-- Step 5A: Narrow uq_active_bill_per_session to enforce uniqueness only on active parent bills
-- (status <> 'VOID' AND parent_bill_id IS NULL), allowing split child bills (parent_bill_id IS NOT NULL)
-- created by equal-split and item-split workflows to coexist under the same dining session.

DO $$
DECLARE
  dup_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO dup_count
  FROM (
    SELECT "tenant_id", "session_id"
    FROM "bills"
    WHERE "status" <> 'VOID'
      AND "parent_bill_id" IS NULL
    GROUP BY "tenant_id", "session_id"
    HAVING COUNT(*) > 1
  ) AS duplicate_active_parents;

  IF dup_count > 0 THEN
    RAISE EXCEPTION 'Cannot recreate uq_active_bill_per_session: found % dining session(s) with duplicate active parent bills (status <> VOID AND parent_bill_id IS NULL). Resolve duplicates manually before retrying.', dup_count;
  END IF;
END $$;

DROP INDEX IF EXISTS "uq_active_bill_per_session";

CREATE UNIQUE INDEX "uq_active_bill_per_session"
  ON "bills"("tenant_id", "session_id")
  WHERE "status" <> 'VOID' AND "parent_bill_id" IS NULL;

CREATE INDEX IF NOT EXISTS "bills_tenant_id_parent_bill_id_idx"
  ON "bills"("tenant_id", "parent_bill_id")
  WHERE "parent_bill_id" IS NOT NULL;

