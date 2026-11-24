-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "OrderType" AS ENUM ('DINE_IN', 'TAKEAWAY', 'DELIVERY', 'COUNTER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'PREPARING', 'READY_FOR_PICKUP', 'DISPATCHED', 'DELIVERED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "SplitType" AS ENUM ('NONE', 'EQUAL_SPLIT', 'ITEM_SPLIT');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ManagerApprovalAction" AS ENUM ('DISCOUNT_OVERRIDE', 'VOID_AFTER_KOT', 'BILL_REOPEN', 'WASTE_LOG', 'TABLE_TRANSFER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterEnum
ALTER TYPE "BillLineType" ADD VALUE IF NOT EXISTS 'SERVICE_CHARGE';
ALTER TYPE "BillLineType" ADD VALUE IF NOT EXISTS 'DELIVERY_CHARGE';
ALTER TYPE "BillLineType" ADD VALUE IF NOT EXISTS 'TIP';

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'WALLET';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'ON_ACCOUNT';

-- AlterTable
ALTER TABLE "dining_sessions" ALTER COLUMN "table_id" DROP NOT NULL;
ALTER TABLE "dining_sessions" ADD COLUMN IF NOT EXISTS "order_type" "OrderType" NOT NULL DEFAULT 'DINE_IN';
ALTER TABLE "dining_sessions" ADD COLUMN IF NOT EXISTS "transferred_to_table_id" UUID;
ALTER TABLE "dining_sessions" ADD COLUMN IF NOT EXISTS "merged_into_session_id" UUID;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "order_type" "OrderType" NOT NULL DEFAULT 'DINE_IN';
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "token_number" INTEGER;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_status" "DeliveryStatus";
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customer_name" VARCHAR(120);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customer_phone" VARCHAR(20);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_address" VARCHAR(400);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "rider_name" VARCHAR(120);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "rider_phone" VARCHAR(20);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_charge_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "is_held" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "hold_reason" VARCHAR(200);

-- AlterTable
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "order_type" "OrderType" NOT NULL DEFAULT 'DINE_IN';
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "service_charge_rate_bps" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "service_charge_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "service_charge_opt_out" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "tip_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "tip_payment_method" "PaymentMethod";
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "delivery_charge_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "parent_bill_id" UUID;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "split_type" "SplitType" NOT NULL DEFAULT 'NONE';
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "split_share_index" INTEGER;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "split_total_shares" INTEGER;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "is_held" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "bill_lines" ADD COLUMN IF NOT EXISTS "seat_number" INTEGER;
ALTER TABLE "bill_lines" ADD COLUMN IF NOT EXISTS "guest_index" INTEGER;

-- AlterTable
ALTER TABLE "outlet_settings" ADD COLUMN IF NOT EXISTS "service_charge_rate_bps" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "outlet_settings" ADD COLUMN IF NOT EXISTS "service_charge_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "outlet_settings" ADD COLUMN IF NOT EXISTS "max_cashier_discount_percent" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "outlet_settings" ADD COLUMN IF NOT EXISTS "max_manager_discount_percent" INTEGER NOT NULL DEFAULT 20;

-- CreateTable
CREATE TABLE IF NOT EXISTS "daily_token_sequences" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "sequence_date" VARCHAR(10) NOT NULL,
    "last_token_number" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "daily_token_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "manager_approvals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "action_type" "ManagerApprovalAction" NOT NULL,
    "authorized_by_membership_id" UUID NOT NULL,
    "requested_by_membership_id" UUID,
    "reason" VARCHAR(250) NOT NULL,
    "metadata_json" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manager_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "food_waste_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "menu_item_id" UUID,
    "order_item_id" UUID,
    "quantity" INTEGER NOT NULL,
    "reason" VARCHAR(250) NOT NULL,
    "waste_cost_paise" INTEGER NOT NULL,
    "logged_by_membership_id" UUID NOT NULL,
    "manager_approval_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_waste_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "daily_token_sequences_tenant_id_outlet_id_sequence_date_key" ON "daily_token_sequences"("tenant_id", "outlet_id", "sequence_date");
CREATE INDEX IF NOT EXISTS "daily_token_sequences_tenant_id_outlet_id_sequence_date_idx" ON "daily_token_sequences"("tenant_id", "outlet_id", "sequence_date");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "manager_approvals_tenant_id_outlet_id_action_type_created_at_idx" ON "manager_approvals"("tenant_id", "outlet_id", "action_type", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "food_waste_logs_tenant_id_outlet_id_created_at_idx" ON "food_waste_logs"("tenant_id", "outlet_id", "created_at");

-- AddForeignKey
ALTER TABLE "dining_sessions" ADD CONSTRAINT "dining_sessions_transferred_to_table_id_fkey" FOREIGN KEY ("transferred_to_table_id") REFERENCES "restaurant_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "dining_sessions" ADD CONSTRAINT "dining_sessions_merged_into_session_id_fkey" FOREIGN KEY ("merged_into_session_id") REFERENCES "dining_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_parent_bill_id_fkey" FOREIGN KEY ("parent_bill_id") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_token_sequences" ADD CONSTRAINT "daily_token_sequences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "daily_token_sequences" ADD CONSTRAINT "daily_token_sequences_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manager_approvals" ADD CONSTRAINT "manager_approvals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "manager_approvals" ADD CONSTRAINT "manager_approvals_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "manager_approvals" ADD CONSTRAINT "manager_approvals_authorized_by_membership_id_fkey" FOREIGN KEY ("authorized_by_membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "manager_approvals" ADD CONSTRAINT "manager_approvals_requested_by_membership_id_fkey" FOREIGN KEY ("requested_by_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_waste_logs" ADD CONSTRAINT "food_waste_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "food_waste_logs" ADD CONSTRAINT "food_waste_logs_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "food_waste_logs" ADD CONSTRAINT "food_waste_logs_logged_by_membership_id_fkey" FOREIGN KEY ("logged_by_membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "food_waste_logs" ADD CONSTRAINT "food_waste_logs_manager_approval_id_fkey" FOREIGN KEY ("manager_approval_id") REFERENCES "manager_approvals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

