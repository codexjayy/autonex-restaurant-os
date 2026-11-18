-- AutoNex Restaurant OS — Migration: Customer Management & Loyalty Module
-- Creates Customer, Loyalty Ledger, Loyalty Config, Coupon, Coupon Redemption, Customer Feedback

-- 1. Create Enums
DO $$ BEGIN
  CREATE TYPE "LoyaltyTransactionType" AS ENUM ('EARN', 'REDEEM', 'REVERSAL', 'ADJUSTMENT', 'EXPIRY');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "CouponDiscountType" AS ENUM ('FLAT_AMOUNT', 'PERCENTAGE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "CouponApplicableType" AS ENUM ('ALL', 'FIRST_ORDER_ONLY', 'REPEAT_CUSTOMER_ONLY');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Create Customers Table
CREATE TABLE IF NOT EXISTS "customers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "phone" VARCHAR(20) NOT NULL,
  "email" VARCHAR(255),
  "birthdate" DATE,
  "anniversary_date" DATE,
  "notes" VARCHAR(500),
  "marketing_consent" BOOLEAN NOT NULL DEFAULT true,
  "total_visits" INTEGER NOT NULL DEFAULT 0,
  "total_spent_paise" BIGINT NOT NULL DEFAULT 0,
  "loyalty_points_balance" INTEGER NOT NULL DEFAULT 0,
  "first_visit_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_visit_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- 3. Create Loyalty Program Configs Table
CREATE TABLE IF NOT EXISTS "loyalty_program_configs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "points_per_hundred_rupees" INTEGER NOT NULL DEFAULT 5,
  "min_order_value_paise" INTEGER NOT NULL DEFAULT 10000,
  "redemption_value_paise_per_point" INTEGER NOT NULL DEFAULT 100,
  "max_redemption_percent" INTEGER NOT NULL DEFAULT 50,
  "min_points_to_redeem" INTEGER NOT NULL DEFAULT 20,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "loyalty_program_configs_pkey" PRIMARY KEY ("id")
);

-- 4. Create Coupons Table
CREATE TABLE IF NOT EXISTS "coupons" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "outlet_id" UUID,
  "code" VARCHAR(30) NOT NULL,
  "title" VARCHAR(100) NOT NULL,
  "description" VARCHAR(255),
  "discount_type" "CouponDiscountType" NOT NULL,
  "discount_value" INTEGER NOT NULL,
  "min_bill_amount_paise" INTEGER NOT NULL DEFAULT 0,
  "max_discount_paise" INTEGER,
  "valid_from" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "valid_until" TIMESTAMPTZ NOT NULL,
  "usage_limit_total" INTEGER,
  "usage_limit_per_customer" INTEGER NOT NULL DEFAULT 1,
  "times_used" INTEGER NOT NULL DEFAULT 0,
  "target_customer_id" UUID,
  "applicable_type" "CouponApplicableType" NOT NULL DEFAULT 'ALL',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- 5. Alter Bills Table (customer, coupon, loyalty fields)
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "customer_id" UUID;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "coupon_id" UUID;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "loyalty_points_earned" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "loyalty_points_redeemed" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "loyalty_discount_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "coupon_discount_paise" INTEGER NOT NULL DEFAULT 0;

-- 6. Alter Dining Sessions Table (customer relation)
ALTER TABLE "dining_sessions" ADD COLUMN IF NOT EXISTS "customer_id" UUID;

-- 7. Create Customer Loyalty Ledgers Table
CREATE TABLE IF NOT EXISTS "customer_loyalty_ledgers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "outlet_id" UUID,
  "bill_id" UUID,
  "transaction_type" "LoyaltyTransactionType" NOT NULL,
  "points" INTEGER NOT NULL,
  "balance_after" INTEGER NOT NULL,
  "reason" VARCHAR(200),
  "metadata_json" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_loyalty_ledgers_pkey" PRIMARY KEY ("id")
);

-- 8. Create Coupon Redemptions Table
CREATE TABLE IF NOT EXISTS "coupon_redemptions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "coupon_id" UUID NOT NULL,
  "customer_id" UUID,
  "bill_id" UUID NOT NULL,
  "discount_paise" INTEGER NOT NULL,
  "redeemed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- 9. Create Customer Feedbacks Table
CREATE TABLE IF NOT EXISTS "customer_feedbacks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "bill_id" UUID,
  "session_id" UUID,
  "customer_id" UUID,
  "customer_name" VARCHAR(100),
  "customer_phone" VARCHAR(20),
  "overall_rating" INTEGER NOT NULL,
  "food_rating" INTEGER NOT NULL,
  "service_rating" INTEGER NOT NULL,
  "ambience_rating" INTEGER,
  "comments" VARCHAR(500),
  "is_public" BOOLEAN NOT NULL DEFAULT true,
  "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_feedbacks_pkey" PRIMARY KEY ("id")
);

-- 10. Constraints & Foreign Keys
-- customers
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- loyalty_program_configs
ALTER TABLE "loyalty_program_configs" ADD CONSTRAINT "loyalty_program_configs_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- coupons
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_outlet_id_fkey"
  FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_target_customer_id_fkey"
  FOREIGN KEY ("target_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- customer_loyalty_ledgers
ALTER TABLE "customer_loyalty_ledgers" ADD CONSTRAINT "customer_loyalty_ledgers_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_loyalty_ledgers" ADD CONSTRAINT "customer_loyalty_ledgers_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_loyalty_ledgers" ADD CONSTRAINT "customer_loyalty_ledgers_outlet_id_fkey"
  FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_loyalty_ledgers" ADD CONSTRAINT "customer_loyalty_ledgers_bill_id_fkey"
  FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- coupon_redemptions
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey"
  FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_bill_id_fkey"
  FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- customer_feedbacks
ALTER TABLE "customer_feedbacks" ADD CONSTRAINT "customer_feedbacks_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_feedbacks" ADD CONSTRAINT "customer_feedbacks_outlet_id_fkey"
  FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_feedbacks" ADD CONSTRAINT "customer_feedbacks_bill_id_fkey"
  FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_feedbacks" ADD CONSTRAINT "customer_feedbacks_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "dining_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_feedbacks" ADD CONSTRAINT "customer_feedbacks_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- bills customer & coupon FKs
ALTER TABLE "bills" ADD CONSTRAINT "bills_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "bills" ADD CONSTRAINT "bills_coupon_id_fkey"
  FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- dining_sessions customer FK
ALTER TABLE "dining_sessions" ADD CONSTRAINT "dining_sessions_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 11. Indexes & Uniques
CREATE UNIQUE INDEX IF NOT EXISTS "customers_tenant_id_phone_key" ON "customers"("tenant_id", "phone");
CREATE INDEX IF NOT EXISTS "customers_tenant_id_phone_idx" ON "customers"("tenant_id", "phone");
CREATE INDEX IF NOT EXISTS "customers_tenant_id_total_spent_paise_idx" ON "customers"("tenant_id", "total_spent_paise" DESC);
CREATE INDEX IF NOT EXISTS "customers_tenant_id_total_visits_idx" ON "customers"("tenant_id", "total_visits" DESC);

CREATE UNIQUE INDEX IF NOT EXISTS "loyalty_program_configs_tenant_id_key" ON "loyalty_program_configs"("tenant_id");

CREATE UNIQUE INDEX IF NOT EXISTS "coupons_tenant_id_code_key" ON "coupons"("tenant_id", "code");
CREATE INDEX IF NOT EXISTS "coupons_tenant_id_is_active_valid_until_idx" ON "coupons"("tenant_id", "is_active", "valid_until");

CREATE UNIQUE INDEX IF NOT EXISTS "customer_loyalty_ledgers_tenant_id_customer_id_bill_id_trans_key"
  ON "customer_loyalty_ledgers"("tenant_id", "customer_id", "bill_id", "transaction_type");
CREATE INDEX IF NOT EXISTS "customer_loyalty_ledgers_tenant_id_customer_id_created_at_idx"
  ON "customer_loyalty_ledgers"("tenant_id", "customer_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "coupon_redemptions_tenant_id_coupon_id_customer_id_idx"
  ON "coupon_redemptions"("tenant_id", "coupon_id", "customer_id");
CREATE INDEX IF NOT EXISTS "coupon_redemptions_tenant_id_bill_id_idx"
  ON "coupon_redemptions"("tenant_id", "bill_id");

CREATE INDEX IF NOT EXISTS "customer_feedbacks_tenant_id_outlet_id_submitted_at_idx"
  ON "customer_feedbacks"("tenant_id", "outlet_id", "submitted_at" DESC);
CREATE INDEX IF NOT EXISTS "customer_feedbacks_tenant_id_overall_rating_idx"
  ON "customer_feedbacks"("tenant_id", "overall_rating");

CREATE INDEX IF NOT EXISTS "bills_tenant_id_customer_id_idx" ON "bills"("tenant_id", "customer_id");
CREATE INDEX IF NOT EXISTS "bills_tenant_id_coupon_id_idx" ON "bills"("tenant_id", "coupon_id");

