-- CreateEnum
CREATE TYPE "OutletType" AS ENUM ('STANDARD', 'CENTRAL_KITCHEN', 'DRIVE_THRU', 'FOOD_TRUCK', 'KIOSK');

-- CreateEnum
CREATE TYPE "FranchiseModel" AS ENUM ('COCO', 'FOFO', 'FOCO');

-- CreateEnum
CREATE TYPE "IndentStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'IN_PRODUCTION', 'DISPATCHED', 'RECEIVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ProductionBatchStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'QUALITY_CHECK', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FranchiseSettlementStatus" AS ENUM ('PENDING', 'INVOICED', 'PAID', 'DISPUTED');

-- AlterTable
ALTER TABLE "outlets" 
  ADD COLUMN "outlet_type" "OutletType" NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN "franchise_model" "FranchiseModel" NOT NULL DEFAULT 'COCO',
  ADD COLUMN "royalty_fee_bps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "marketing_fee_bps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "franchisee_name" VARCHAR(120),
  ADD COLUMN "franchisee_phone" VARCHAR(30),
  ADD COLUMN "franchisee_email" VARCHAR(255);

-- CreateTable
CREATE TABLE "central_kitchen_indents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "indent_number" VARCHAR(50) NOT NULL,
    "requesting_outlet_id" UUID NOT NULL,
    "central_kitchen_outlet_id" UUID NOT NULL,
    "status" "IndentStatus" NOT NULL DEFAULT 'DRAFT',
    "requested_delivery_date" DATE NOT NULL,
    "dispatched_at" TIMESTAMPTZ,
    "received_at" TIMESTAMPTZ,
    "notes" VARCHAR(500),
    "dispatch_notes" VARCHAR(500),
    "total_estimated_cost_paise" BIGINT NOT NULL DEFAULT 0,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "central_kitchen_indents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "central_kitchen_indent_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "indent_id" UUID NOT NULL,
    "inventory_item_id" UUID NOT NULL,
    "requested_quantity" DECIMAL(14,3) NOT NULL,
    "approved_quantity" DECIMAL(14,3),
    "dispatched_quantity" DECIMAL(14,3),
    "received_quantity" DECIMAL(14,3),
    "unit_cost_paise" INTEGER NOT NULL DEFAULT 0,
    "discrepancy_reason" VARCHAR(255),

    CONSTRAINT "central_kitchen_indent_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_batches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "batch_number" VARCHAR(50) NOT NULL,
    "recipe_id" UUID,
    "produced_inventory_item_id" UUID NOT NULL,
    "target_quantity" DECIMAL(14,3) NOT NULL,
    "actual_yield" DECIMAL(14,3),
    "status" "ProductionBatchStatus" NOT NULL DEFAULT 'PLANNED',
    "started_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "total_cost_paise" INTEGER NOT NULL DEFAULT 0,
    "qc_notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "production_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outlet_menu_overrides" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "menu_item_id" UUID NOT NULL,
    "price_paise" INTEGER,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "outlet_menu_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "franchise_settlements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "settlement_number" VARCHAR(50) NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "gross_sales_paise" BIGINT NOT NULL DEFAULT 0,
    "net_sales_paise" BIGINT NOT NULL DEFAULT 0,
    "royalty_bps" INTEGER NOT NULL DEFAULT 0,
    "royalty_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "marketing_bps" INTEGER NOT NULL DEFAULT 0,
    "marketing_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "tech_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "total_payable_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "balance_paise" INTEGER NOT NULL DEFAULT 0,
    "status" "FranchiseSettlementStatus" NOT NULL DEFAULT 'PENDING',
    "paid_at" TIMESTAMPTZ,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "franchise_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "central_kitchen_indents_tenant_id_indent_number_key" ON "central_kitchen_indents"("tenant_id", "indent_number");

-- CreateIndex
CREATE INDEX "central_kitchen_indents_tenant_id_requesting_outlet_id_statu_idx" ON "central_kitchen_indents"("tenant_id", "requesting_outlet_id", "status");

-- CreateIndex
CREATE INDEX "central_kitchen_indents_tenant_id_central_kitchen_outlet_id__idx" ON "central_kitchen_indents"("tenant_id", "central_kitchen_outlet_id", "status");

-- CreateIndex
CREATE INDEX "central_kitchen_indents_tenant_id_requested_delivery_date_idx" ON "central_kitchen_indents"("tenant_id", "requested_delivery_date");

-- CreateIndex
CREATE INDEX "central_kitchen_indent_items_tenant_id_indent_id_idx" ON "central_kitchen_indent_items"("tenant_id", "indent_id");

-- CreateIndex
CREATE INDEX "central_kitchen_indent_items_tenant_id_inventory_item_id_idx" ON "central_kitchen_indent_items"("tenant_id", "inventory_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_batches_tenant_id_batch_number_key" ON "production_batches"("tenant_id", "batch_number");

-- CreateIndex
CREATE INDEX "production_batches_tenant_id_outlet_id_status_idx" ON "production_batches"("tenant_id", "outlet_id", "status");

-- CreateIndex
CREATE INDEX "production_batches_tenant_id_recipe_id_idx" ON "production_batches"("tenant_id", "recipe_id");

-- CreateIndex
CREATE UNIQUE INDEX "outlet_menu_overrides_tenant_id_outlet_id_menu_item_id_key" ON "outlet_menu_overrides"("tenant_id", "outlet_id", "menu_item_id");

-- CreateIndex
CREATE INDEX "outlet_menu_overrides_tenant_id_outlet_id_is_available_idx" ON "outlet_menu_overrides"("tenant_id", "outlet_id", "is_available");

-- CreateIndex
CREATE UNIQUE INDEX "franchise_settlements_tenant_id_settlement_number_key" ON "franchise_settlements"("tenant_id", "settlement_number");

-- CreateIndex
CREATE INDEX "franchise_settlements_tenant_id_outlet_id_status_idx" ON "franchise_settlements"("tenant_id", "outlet_id", "status");

-- CreateIndex
CREATE INDEX "franchise_settlements_tenant_id_period_start_period_end_idx" ON "franchise_settlements"("tenant_id", "period_start", "period_end");

-- AddForeignKey
ALTER TABLE "central_kitchen_indents" ADD CONSTRAINT "central_kitchen_indents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "central_kitchen_indents" ADD CONSTRAINT "central_kitchen_indents_requesting_outlet_id_fkey" FOREIGN KEY ("requesting_outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "central_kitchen_indents" ADD CONSTRAINT "central_kitchen_indents_central_kitchen_outlet_id_fkey" FOREIGN KEY ("central_kitchen_outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "central_kitchen_indent_items" ADD CONSTRAINT "central_kitchen_indent_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "central_kitchen_indent_items" ADD CONSTRAINT "central_kitchen_indent_items_indent_id_fkey" FOREIGN KEY ("indent_id") REFERENCES "central_kitchen_indents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "central_kitchen_indent_items" ADD CONSTRAINT "central_kitchen_indent_items_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_batches" ADD CONSTRAINT "production_batches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_batches" ADD CONSTRAINT "production_batches_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_batches" ADD CONSTRAINT "production_batches_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_batches" ADD CONSTRAINT "production_batches_produced_inventory_item_id_fkey" FOREIGN KEY ("produced_inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlet_menu_overrides" ADD CONSTRAINT "outlet_menu_overrides_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlet_menu_overrides" ADD CONSTRAINT "outlet_menu_overrides_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlet_menu_overrides" ADD CONSTRAINT "outlet_menu_overrides_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "franchise_settlements" ADD CONSTRAINT "franchise_settlements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "franchise_settlements" ADD CONSTRAINT "franchise_settlements_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

