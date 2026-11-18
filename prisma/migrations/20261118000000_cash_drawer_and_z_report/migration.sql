-- AutoNex Phase 1: Cash Drawer Sessions & Daily Z-Report Migration

-- CreateEnum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CashDrawerStatus') THEN
    CREATE TYPE "CashDrawerStatus" AS ENUM ('OPEN', 'CLOSED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CashMovementType') THEN
    CREATE TYPE "CashMovementType" AS ENUM ('SALE', 'ADDITION', 'EXPENSE', 'VENDOR_PAYOUT', 'WITHDRAWAL');
  END IF;
END $$;

-- AlterTable payment_attempts
ALTER TABLE "payment_attempts" ADD COLUMN IF NOT EXISTS "drawer_session_id" UUID;

-- CreateTable cash_drawer_sessions
CREATE TABLE IF NOT EXISTS "cash_drawer_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "opened_by_membership_id" UUID NOT NULL,
    "closed_by_membership_id" UUID,
    "opening_float_paise" INTEGER NOT NULL,
    "closing_actual_paise" INTEGER,
    "closing_expected_paise" INTEGER,
    "variance_paise" INTEGER,
    "status" "CashDrawerStatus" NOT NULL DEFAULT 'OPEN',
    "notes" VARCHAR(500),
    "opened_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_drawer_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable cash_movements
CREATE TABLE IF NOT EXISTS "cash_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "drawer_session_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "movement_type" "CashMovementType" NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "payment_attempt_id" UUID,
    "reason" VARCHAR(250),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable z_reports
CREATE TABLE IF NOT EXISTS "z_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_number" VARCHAR(40) NOT NULL,
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "drawer_session_id" UUID NOT NULL,
    "generated_by_user_id" UUID NOT NULL,
    "business_date" VARCHAR(10) NOT NULL,
    "opening_float_paise" INTEGER NOT NULL,
    "gross_sales_paise" INTEGER NOT NULL,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "net_sales_paise" INTEGER NOT NULL,
    "cash_sales_paise" INTEGER NOT NULL DEFAULT 0,
    "upi_sales_paise" INTEGER NOT NULL DEFAULT 0,
    "card_sales_paise" INTEGER NOT NULL DEFAULT 0,
    "other_sales_paise" INTEGER NOT NULL DEFAULT 0,
    "taxable_paise" INTEGER NOT NULL DEFAULT 0,
    "cgst_paise" INTEGER NOT NULL DEFAULT 0,
    "sgst_paise" INTEGER NOT NULL DEFAULT 0,
    "cash_additions_paise" INTEGER NOT NULL DEFAULT 0,
    "cash_expenses_paise" INTEGER NOT NULL DEFAULT 0,
    "expected_cash_paise" INTEGER NOT NULL,
    "actual_cash_paise" INTEGER NOT NULL,
    "variance_paise" INTEGER NOT NULL,
    "summary_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "z_reports_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE INDEX IF NOT EXISTS "payment_attempts_tenant_id_outlet_id_drawer_session_id_idx" ON "payment_attempts"("tenant_id", "outlet_id", "drawer_session_id");
CREATE INDEX IF NOT EXISTS "cash_drawer_sessions_tenant_id_outlet_id_status_idx" ON "cash_drawer_sessions"("tenant_id", "outlet_id", "status");
CREATE INDEX IF NOT EXISTS "cash_drawer_sessions_tenant_id_opened_at_idx" ON "cash_drawer_sessions"("tenant_id", "opened_at" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_active_drawer_session_per_outlet" ON "cash_drawer_sessions"("tenant_id", "outlet_id") WHERE status = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS "cash_movements_drawer_session_id_payment_attempt_id_key" ON "cash_movements"("drawer_session_id", "payment_attempt_id");
CREATE INDEX IF NOT EXISTS "cash_movements_tenant_id_outlet_id_drawer_session_id_created__idx" ON "cash_movements"("tenant_id", "outlet_id", "drawer_session_id", "created_at");

CREATE UNIQUE INDEX IF NOT EXISTS "z_reports_report_number_key" ON "z_reports"("report_number");
CREATE UNIQUE INDEX IF NOT EXISTS "z_reports_drawer_session_id_key" ON "z_reports"("drawer_session_id");
CREATE INDEX IF NOT EXISTS "z_reports_tenant_id_outlet_id_business_date_idx" ON "z_reports"("tenant_id", "outlet_id", "business_date");

-- Foreign Keys
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_attempts_drawer_session_id_fkey') THEN
    ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_drawer_session_id_fkey" FOREIGN KEY ("drawer_session_id") REFERENCES "cash_drawer_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_drawer_sessions_tenant_id_fkey') THEN
    ALTER TABLE "cash_drawer_sessions" ADD CONSTRAINT "cash_drawer_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_drawer_sessions_outlet_id_fkey') THEN
    ALTER TABLE "cash_drawer_sessions" ADD CONSTRAINT "cash_drawer_sessions_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_drawer_sessions_opened_by_membership_id_fkey') THEN
    ALTER TABLE "cash_drawer_sessions" ADD CONSTRAINT "cash_drawer_sessions_opened_by_membership_id_fkey" FOREIGN KEY ("opened_by_membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_drawer_sessions_closed_by_membership_id_fkey') THEN
    ALTER TABLE "cash_drawer_sessions" ADD CONSTRAINT "cash_drawer_sessions_closed_by_membership_id_fkey" FOREIGN KEY ("closed_by_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_movements_tenant_id_fkey') THEN
    ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_movements_outlet_id_fkey') THEN
    ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_movements_drawer_session_id_fkey') THEN
    ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_drawer_session_id_fkey" FOREIGN KEY ("drawer_session_id") REFERENCES "cash_drawer_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_movements_membership_id_fkey') THEN
    ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_movements_payment_attempt_id_fkey') THEN
    ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_payment_attempt_id_fkey" FOREIGN KEY ("payment_attempt_id") REFERENCES "payment_attempts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'z_reports_tenant_id_fkey') THEN
    ALTER TABLE "z_reports" ADD CONSTRAINT "z_reports_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'z_reports_outlet_id_fkey') THEN
    ALTER TABLE "z_reports" ADD CONSTRAINT "z_reports_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'z_reports_drawer_session_id_fkey') THEN
    ALTER TABLE "z_reports" ADD CONSTRAINT "z_reports_drawer_session_id_fkey" FOREIGN KEY ("drawer_session_id") REFERENCES "cash_drawer_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'z_reports_generated_by_user_id_fkey') THEN
    ALTER TABLE "z_reports" ADD CONSTRAINT "z_reports_generated_by_user_id_fkey" FOREIGN KEY ("generated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

