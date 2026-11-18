-- AutoNex Restaurant OS — Phase 9: Recipes, Food Costing & Stock Deduction Lifecycle
-- Idempotent, non-destructive migration

-- 1. Create Enum StockDeductionStatus if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StockDeductionStatus') THEN
    CREATE TYPE "StockDeductionStatus" AS ENUM ('DEDUCTED', 'REVERSED');
  END IF;
END
$$;

-- 2. Alter Table: recipes
ALTER TABLE "recipes"
  ADD COLUMN IF NOT EXISTS "outlet_id" UUID,
  ADD COLUMN IF NOT EXISTS "name" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "description" VARCHAR(280),
  ADD COLUMN IF NOT EXISTS "serving_size" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "is_sub_recipe" BOOLEAN NOT NULL DEFAULT false;

-- Make menu_item_id nullable in recipes (to allow standalone prep/sub-recipes)
ALTER TABLE "recipes" ALTER COLUMN "menu_item_id" DROP NOT NULL;

-- Foreign key for outlet_id if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recipes_outlet_id_fkey'
  ) THEN
    ALTER TABLE "recipes"
      ADD CONSTRAINT "recipes_outlet_id_fkey"
      FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS "recipes_tenant_id_outlet_id_idx" ON "recipes"("tenant_id", "outlet_id");

-- 3. Alter Table: recipe_items
ALTER TABLE "recipe_items"
  ADD COLUMN IF NOT EXISTS "sub_recipe_id" UUID,
  ADD COLUMN IF NOT EXISTS "unit" "InventoryUnit" NOT NULL DEFAULT 'GRAM',
  ADD COLUMN IF NOT EXISTS "sort_order" INTEGER NOT NULL DEFAULT 0;

-- Make inventory_item_id nullable in recipe_items (to allow sub-recipe lines)
ALTER TABLE "recipe_items" ALTER COLUMN "inventory_item_id" DROP NOT NULL;

-- Foreign key for sub_recipe_id if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recipe_items_sub_recipe_id_fkey'
  ) THEN
    ALTER TABLE "recipe_items"
      ADD CONSTRAINT "recipe_items_sub_recipe_id_fkey"
      FOREIGN KEY ("sub_recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

-- Drop strict unique index on [recipe_id, inventory_item_id] to support sub-recipes and flexible ingredient lines
DROP INDEX IF EXISTS "recipe_items_recipe_id_inventory_item_id_key";

-- 4. Create Table: recipe_histories
CREATE TABLE IF NOT EXISTS "recipe_histories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "recipe_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "snapshot_json" JSONB NOT NULL,
  "total_cost_paise" INTEGER NOT NULL,
  "cost_per_serving_paise" INTEGER NOT NULL,
  "changed_by_membership_id" UUID,
  "reason" VARCHAR(240),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "recipe_histories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recipe_histories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recipe_histories_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recipe_histories_changed_by_membership_id_fkey" FOREIGN KEY ("changed_by_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "recipe_histories_tenant_id_recipe_id_version_idx" ON "recipe_histories"("tenant_id", "recipe_id", "version");

-- 5. Create Table: order_stock_deductions
CREATE TABLE IF NOT EXISTS "order_stock_deductions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "status" "StockDeductionStatus" NOT NULL DEFAULT 'DEDUCTED',
  "total_cost_paise" INTEGER NOT NULL DEFAULT 0,
  "items_json" JSONB NOT NULL,
  "deducted_by_membership_id" UUID,
  "reversed_by_membership_id" UUID,
  "reversal_reason" VARCHAR(240),
  "deducted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reversed_at" TIMESTAMPTZ,

  CONSTRAINT "order_stock_deductions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_stock_deductions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "order_stock_deductions_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "order_stock_deductions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "order_stock_deductions_order_id_key" ON "order_stock_deductions"("order_id");
CREATE INDEX IF NOT EXISTS "order_stock_deductions_tenant_id_outlet_id_status_idx" ON "order_stock_deductions"("tenant_id", "outlet_id", "status");

-- 6. Enable and Force Row Level Security (RLS) on new tables
DO $$
DECLARE
  tbl TEXT;
  new_tables TEXT[] := ARRAY['recipe_histories', 'order_stock_deductions'];
BEGIN
  FOREACH tbl IN ARRAY new_tables LOOP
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

-- 7. Grant permissions to application and admin database roles
GRANT SELECT, INSERT, UPDATE, DELETE ON 
  recipe_histories,
  order_stock_deductions
TO autonex_app, autonex_admin;

