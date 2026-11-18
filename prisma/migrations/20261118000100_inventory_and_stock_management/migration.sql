-- AutoNex Restaurant OS — Phase 8: Inventory & Stock Management Migration
-- Fully non-destructive, idempotently creates inventory, stock ledger, transfers, and recipe schemas

-- 1. Create Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InventoryUnit') THEN
    CREATE TYPE "InventoryUnit" AS ENUM ('KG', 'GRAM', 'LITRE', 'ML', 'PIECES', 'PACKETS');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StockMovementType') THEN
    CREATE TYPE "StockMovementType" AS ENUM ('OPENING', 'ADDITION', 'CONSUMPTION', 'ADJUSTMENT', 'WASTAGE', 'TRANSFER_OUT', 'TRANSFER_IN');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StockTransferStatus') THEN
    CREATE TYPE "StockTransferStatus" AS ENUM ('PENDING', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED');
  END IF;
END
$$;

-- 2. Create Table: inventory_categories
CREATE TABLE IF NOT EXISTS "inventory_categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "description" VARCHAR(255),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "inventory_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inventory_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "inventory_categories_tenant_id_name_key" ON "inventory_categories"("tenant_id", "name");
CREATE INDEX IF NOT EXISTS "inventory_categories_tenant_id_sort_order_idx" ON "inventory_categories"("tenant_id", "sort_order");

-- 3. Create Table: inventory_items
CREATE TABLE IF NOT EXISTS "inventory_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "category_id" UUID,
  "name" VARCHAR(120) NOT NULL,
  "sku" VARCHAR(60),
  "barcode" VARCHAR(60),
  "description" VARCHAR(255),
  "unit" "InventoryUnit" NOT NULL,
  "storage_unit" "InventoryUnit",
  "conversion_factor" DECIMAL(12,4) NOT NULL DEFAULT 1.0,
  "default_cost_paise" INTEGER NOT NULL DEFAULT 0,
  "min_stock_level" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "reorder_quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inventory_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "inventory_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "inventory_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "inventory_items_tenant_id_sku_key" ON "inventory_items"("tenant_id", "sku");
CREATE INDEX IF NOT EXISTS "inventory_items_tenant_id_name_idx" ON "inventory_items"("tenant_id", "name");
CREATE INDEX IF NOT EXISTS "inventory_items_tenant_id_category_id_is_active_idx" ON "inventory_items"("tenant_id", "category_id", "is_active");

-- 4. Create Table: outlet_stocks
CREATE TABLE IF NOT EXISTS "outlet_stocks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "inventory_item_id" UUID NOT NULL,
  "current_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
  "min_stock_level" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "reorder_quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "avg_cost_paise" INTEGER NOT NULL DEFAULT 0,
  "last_restocked_at" TIMESTAMPTZ,
  "last_audited_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "outlet_stocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "outlet_stocks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "outlet_stocks_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "outlet_stocks_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "outlet_stocks_outlet_id_inventory_item_id_key" ON "outlet_stocks"("outlet_id", "inventory_item_id");
CREATE INDEX IF NOT EXISTS "outlet_stocks_tenant_id_outlet_id_idx" ON "outlet_stocks"("tenant_id", "outlet_id");

-- 5. Create Table: stock_movements (Immutable Ledger)
CREATE TABLE IF NOT EXISTS "stock_movements" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "inventory_item_id" UUID NOT NULL,
  "movement_type" "StockMovementType" NOT NULL,
  "quantity_delta" DECIMAL(14,3) NOT NULL,
  "quantity_before" DECIMAL(14,3) NOT NULL,
  "quantity_after" DECIMAL(14,3) NOT NULL,
  "unit_cost_paise" INTEGER NOT NULL DEFAULT 0,
  "total_cost_paise" INTEGER NOT NULL DEFAULT 0,
  "reason" VARCHAR(255),
  "batch_number" VARCHAR(60),
  "reference_number" VARCHAR(80),
  "recorded_by_membership_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_movements_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_movements_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_movements_recorded_by_membership_id_fkey" FOREIGN KEY ("recorded_by_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "stock_movements_tenant_id_outlet_id_inventory_item_id_idx" ON "stock_movements"("tenant_id", "outlet_id", "inventory_item_id");
CREATE INDEX IF NOT EXISTS "stock_movements_tenant_id_outlet_id_movement_type_idx" ON "stock_movements"("tenant_id", "outlet_id", "movement_type");
CREATE INDEX IF NOT EXISTS "stock_movements_tenant_id_created_at_idx" ON "stock_movements"("tenant_id", "created_at");

-- 6. Create Table: stock_transfers
CREATE TABLE IF NOT EXISTS "stock_transfers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "transfer_number" VARCHAR(50) NOT NULL,
  "source_outlet_id" UUID NOT NULL,
  "target_outlet_id" UUID NOT NULL,
  "status" "StockTransferStatus" NOT NULL DEFAULT 'PENDING',
  "notes" VARCHAR(255),
  "initiated_by_membership_id" UUID NOT NULL,
  "received_by_membership_id" UUID,
  "initiated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ,
  "cancelled_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_transfers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_transfers_source_outlet_id_fkey" FOREIGN KEY ("source_outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_transfers_target_outlet_id_fkey" FOREIGN KEY ("target_outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_transfers_initiated_by_membership_id_fkey" FOREIGN KEY ("initiated_by_membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "stock_transfers_received_by_membership_id_fkey" FOREIGN KEY ("received_by_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "stock_transfers_tenant_id_transfer_number_key" ON "stock_transfers"("tenant_id", "transfer_number");
CREATE INDEX IF NOT EXISTS "stock_transfers_tenant_id_source_outlet_id_idx" ON "stock_transfers"("tenant_id", "source_outlet_id");
CREATE INDEX IF NOT EXISTS "stock_transfers_tenant_id_target_outlet_id_idx" ON "stock_transfers"("tenant_id", "target_outlet_id");

-- 7. Create Table: stock_transfer_items
CREATE TABLE IF NOT EXISTS "stock_transfer_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "transfer_id" UUID NOT NULL,
  "inventory_item_id" UUID NOT NULL,
  "quantity" DECIMAL(14,3) NOT NULL,
  "received_quantity" DECIMAL(14,3),
  "unit_cost_paise" INTEGER NOT NULL DEFAULT 0,

  CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_transfer_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_transfer_items_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_transfer_items_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "stock_transfer_items_tenant_id_transfer_id_idx" ON "stock_transfer_items"("tenant_id", "transfer_id");

-- 8. Create Table: recipes (Future Milestone Foundation)
CREATE TABLE IF NOT EXISTS "recipes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "menu_item_id" UUID NOT NULL,
  "yield_servings" DECIMAL(8,2) NOT NULL DEFAULT 1.0,
  "prep_instructions" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "recipes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recipes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recipes_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "recipes_menu_item_id_key" ON "recipes"("menu_item_id");
CREATE INDEX IF NOT EXISTS "recipes_tenant_id_idx" ON "recipes"("tenant_id");

-- 9. Create Table: recipe_items
CREATE TABLE IF NOT EXISTS "recipe_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "recipe_id" UUID NOT NULL,
  "inventory_item_id" UUID NOT NULL,
  "quantity" DECIMAL(14,3) NOT NULL,
  "waste_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0.0,

  CONSTRAINT "recipe_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recipe_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recipe_items_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recipe_items_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "recipe_items_recipe_id_inventory_item_id_key" ON "recipe_items"("recipe_id", "inventory_item_id");
CREATE INDEX IF NOT EXISTS "recipe_items_tenant_id_recipe_id_idx" ON "recipe_items"("tenant_id", "recipe_id");

-- 10. Enable and Force Row Level Security (RLS) on all 8 tables
DO $$
DECLARE
  tbl TEXT;
  new_inv_tables TEXT[] := ARRAY[
    'inventory_categories',
    'inventory_items',
    'outlet_stocks',
    'stock_movements',
    'stock_transfers',
    'stock_transfer_items',
    'recipes',
    'recipe_items'
  ];
BEGIN
  FOREACH tbl IN ARRAY new_inv_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON %I
         FOR ALL TO autonex_app
         USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)
         WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);',
      tbl, tbl
    );
  END LOOP;
END
$$;

-- Grant permissions to application and admin roles
GRANT SELECT, INSERT, UPDATE, DELETE ON 
  inventory_categories,
  inventory_items,
  outlet_stocks,
  stock_movements,
  stock_transfers,
  stock_transfer_items,
  recipes,
  recipe_items
TO autonex_app, autonex_admin;

