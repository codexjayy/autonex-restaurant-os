-- SaaS Subscription Static UPI Payment Proof, Verification & Platform Payment Config
-- Forward-only migration

-- 1. Extend SubscriptionInvoiceStatus enum with verification lifecycle states
ALTER TYPE "SubscriptionInvoiceStatus" ADD VALUE IF NOT EXISTS 'SUBMITTED';
ALTER TYPE "SubscriptionInvoiceStatus" ADD VALUE IF NOT EXISTS 'UNDER_REVIEW';
ALTER TYPE "SubscriptionInvoiceStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

-- 2. Create new enums for SaaS subscription payment methods & proof submissions
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubscriptionPaymentSubmissionStatus') THEN
    CREATE TYPE "SubscriptionPaymentSubmissionStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubscriptionPaymentMethod') THEN
    CREATE TYPE "SubscriptionPaymentMethod" AS ENUM ('STATIC_UPI', 'BANK_TRANSFER', 'RAZORPAY', 'ADMIN_ASSISTED');
  END IF;
END
$$;

-- 3. Extend platform_settings with global AutoNex UPI / payment configuration
ALTER TABLE "platform_settings"
  ADD COLUMN IF NOT EXISTS "upi_id" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "upi_merchant_name" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "upi_qr_image_key" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "upi_payment_instructions" TEXT,
  ADD COLUMN IF NOT EXISTS "supported_payment_methods_json" JSONB NOT NULL DEFAULT '["STATIC_UPI","ADMIN_ASSISTED"]'::jsonb,
  ADD COLUMN IF NOT EXISTS "razorpay_subscriptions_enabled" BOOLEAN NOT NULL DEFAULT false;

-- 4. Extend subscription_invoices with payment method and verification actor metadata
ALTER TABLE "subscription_invoices"
  ADD COLUMN IF NOT EXISTS "payment_method" "SubscriptionPaymentMethod" NOT NULL DEFAULT 'STATIC_UPI',
  ADD COLUMN IF NOT EXISTS "verified_by_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "verified_at" TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'subscription_invoices_verified_by_user_id_fkey'
  ) THEN
    ALTER TABLE "subscription_invoices"
      ADD CONSTRAINT "subscription_invoices_verified_by_user_id_fkey"
      FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- 5. Create subscription_payment_submissions table (tenant-scoped, RLS-protected)
CREATE TABLE IF NOT EXISTS "subscription_payment_submissions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "subscription_id" UUID NOT NULL,
  "invoice_id" UUID NOT NULL,
  "payment_method" "SubscriptionPaymentMethod" NOT NULL DEFAULT 'STATIC_UPI',
  "utr_reference" VARCHAR(64) NOT NULL,
  "submitted_amount_paise" INTEGER NOT NULL,
  "paid_at_client" TIMESTAMPTZ NOT NULL,
  "upi_app" VARCHAR(50),
  "payer_name" VARCHAR(120),
  "screenshot_key" VARCHAR(255),
  "screenshot_mime" VARCHAR(50),
  "status" "SubscriptionPaymentSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
  "submitted_by_user_id" UUID NOT NULL,
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMPTZ,
  "review_notes" VARCHAR(500),
  "rejection_reason" VARCHAR(500),
  "info_request_message" VARCHAR(500),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "subscription_payment_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscription_payment_submissions_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "subscription_payment_submissions_subscription_id_fkey"
    FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "subscription_payment_submissions_invoice_id_fkey"
    FOREIGN KEY ("invoice_id") REFERENCES "subscription_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "subscription_payment_submissions_submitted_by_user_id_fkey"
    FOREIGN KEY ("submitted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "subscription_payment_submissions_reviewed_by_user_id_fkey"
    FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "subscription_payment_submissions_tenant_id_created_at_idx"
  ON "subscription_payment_submissions"("tenant_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "subscription_payment_submissions_invoice_id_created_at_idx"
  ON "subscription_payment_submissions"("invoice_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "subscription_payment_submissions_status_created_at_idx"
  ON "subscription_payment_submissions"("status", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "subscription_payment_submissions_utr_reference_idx"
  ON "subscription_payment_submissions"("utr_reference");

-- Prevent duplicate active/approved UTR reuse globally across all invoices and tenants
CREATE UNIQUE INDEX IF NOT EXISTS "uq_subscription_payment_submission_active_utr"
  ON "subscription_payment_submissions" (UPPER("utr_reference"))
  WHERE "status" IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED');

-- 6. Apply PostgreSQL RLS + FORCE RLS to subscription_payment_submissions
ALTER TABLE "subscription_payment_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscription_payment_submissions" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'autonex_app') THEN
    DROP POLICY IF EXISTS "tenant_isolation_subscription_payment_submissions" ON "subscription_payment_submissions";
    CREATE POLICY "tenant_isolation_subscription_payment_submissions"
      ON "subscription_payment_submissions"
      FOR ALL TO autonex_app
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "subscription_payment_submissions" TO autonex_app;
  END IF;
END
$$;

