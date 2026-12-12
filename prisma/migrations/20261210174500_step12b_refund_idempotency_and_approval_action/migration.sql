-- Step 12B: Add ManagerApprovalAction.REFUND_BILL and database-enforced Refund idempotencyKey

ALTER TYPE "ManagerApprovalAction" ADD VALUE IF NOT EXISTS 'REFUND_BILL';

ALTER TABLE "refunds"
ADD COLUMN IF NOT EXISTS "idempotency_key" VARCHAR(120);

CREATE UNIQUE INDEX IF NOT EXISTS "refunds_tenant_id_idempotency_key_key"
ON "refunds"("tenant_id", "idempotency_key");

