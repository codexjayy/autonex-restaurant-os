-- ORDINO Cleanup Step 9C — Wave 1 Safe Database Cleanup
-- Drops ONLY the 21 empty, zero-caller out-of-scope tables and 14 exclusive enums
-- classified as SAFE TO REMOVE in docs/audit/ORDINO_CLEANUP_STEP_9_DATABASE_AUDIT.md.
-- Preserves all 39 V1 tables, all 4 historical-data tables (cash_drawer_sessions,
-- cash_movements, z_reports, service_requests), and all 9 NEEDS INVESTIGATION tables.

-- 1. Safety guard: abort migration if any target table unexpectedly contains rows
DO $$
DECLARE
  tbl TEXT;
  row_cnt BIGINT;
  wave1_tables TEXT[] := ARRAY[
    'central_kitchen_indent_items',
    'central_kitchen_indents',
    'production_batches',
    'outlet_menu_overrides',
    'franchise_settlements',
    'recipe_items',
    'recipe_histories',
    'order_stock_deductions',
    'recipes',
    'stock_transfer_items',
    'stock_transfers',
    'stock_movements',
    'outlet_stocks',
    'inventory_items',
    'inventory_categories',
    'reservations',
    'waitlist_entries',
    'channel_integrations',
    'communication_logs',
    'communication_configs',
    'customer_consents'
  ];
BEGIN
  FOREACH tbl IN ARRAY wave1_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('SELECT COUNT(*) FROM public.%I', tbl) INTO row_cnt;
      IF row_cnt > 0 THEN
        RAISE EXCEPTION 'Step 9C Wave 1 safety guard aborted: table public.% contains % row(s)', tbl, row_cnt;
      END IF;
    END IF;
  END LOOP;
END
$$;

-- 2. Drop exclusive RLS policies on the 21 Wave 1 tables
DROP POLICY IF EXISTS tenant_isolation_central_kitchen_indent_items ON "central_kitchen_indent_items";
DROP POLICY IF EXISTS tenant_isolation_central_kitchen_indents ON "central_kitchen_indents";
DROP POLICY IF EXISTS tenant_isolation_production_batches ON "production_batches";
DROP POLICY IF EXISTS tenant_isolation_outlet_menu_overrides ON "outlet_menu_overrides";
DROP POLICY IF EXISTS tenant_isolation_franchise_settlements ON "franchise_settlements";
DROP POLICY IF EXISTS tenant_isolation_recipe_items ON "recipe_items";
DROP POLICY IF EXISTS tenant_isolation_recipe_histories ON "recipe_histories";
DROP POLICY IF EXISTS tenant_isolation_order_stock_deductions ON "order_stock_deductions";
DROP POLICY IF EXISTS tenant_isolation_recipes ON "recipes";
DROP POLICY IF EXISTS tenant_isolation_stock_transfer_items ON "stock_transfer_items";
DROP POLICY IF EXISTS tenant_isolation_stock_transfers ON "stock_transfers";
DROP POLICY IF EXISTS tenant_isolation_stock_movements ON "stock_movements";
DROP POLICY IF EXISTS tenant_isolation_outlet_stocks ON "outlet_stocks";
DROP POLICY IF EXISTS tenant_isolation_inventory_items ON "inventory_items";
DROP POLICY IF EXISTS tenant_isolation_inventory_categories ON "inventory_categories";
DROP POLICY IF EXISTS tenant_isolation_reservations ON "reservations";
DROP POLICY IF EXISTS tenant_isolation_waitlist_entries ON "waitlist_entries";
DROP POLICY IF EXISTS tenant_isolation_channel_integrations ON "channel_integrations";
DROP POLICY IF EXISTS tenant_isolation_communication_logs ON "communication_logs";
DROP POLICY IF EXISTS tenant_isolation_communication_configs ON "communication_configs";
DROP POLICY IF EXISTS tenant_isolation_customer_consents ON "customer_consents";

-- 3. Drop the 21 Wave 1 tables in strict child-before-parent foreign-key order
-- MultiStore / Central Kitchen / Franchise (5)
DROP TABLE IF EXISTS "central_kitchen_indent_items";
DROP TABLE IF EXISTS "central_kitchen_indents";
DROP TABLE IF EXISTS "production_batches";
DROP TABLE IF EXISTS "outlet_menu_overrides";
DROP TABLE IF EXISTS "franchise_settlements";

-- Recipes (4)
DROP TABLE IF EXISTS "recipe_items";
DROP TABLE IF EXISTS "recipe_histories";
DROP TABLE IF EXISTS "order_stock_deductions";
DROP TABLE IF EXISTS "recipes";

-- Inventory (6)
DROP TABLE IF EXISTS "stock_transfer_items";
DROP TABLE IF EXISTS "stock_transfers";
DROP TABLE IF EXISTS "stock_movements";
DROP TABLE IF EXISTS "outlet_stocks";
DROP TABLE IF EXISTS "inventory_items";
DROP TABLE IF EXISTS "inventory_categories";

-- Reservations & Waitlist (2)
DROP TABLE IF EXISTS "reservations";
DROP TABLE IF EXISTS "waitlist_entries";

-- Sales Channels (1)
DROP TABLE IF EXISTS "channel_integrations";

-- Communication / WhatsApp (3)
DROP TABLE IF EXISTS "communication_logs";
DROP TABLE IF EXISTS "communication_configs";
DROP TABLE IF EXISTS "customer_consents";

-- 4. Drop the 14 exclusive Wave 1 PostgreSQL enum types
-- (Preserves OrderChannel, OutletType, and FranchiseModel still referenced by orders/outlets)
DROP TYPE IF EXISTS "InventoryUnit";
DROP TYPE IF EXISTS "StockMovementType";
DROP TYPE IF EXISTS "StockTransferStatus";
DROP TYPE IF EXISTS "StockDeductionStatus";
DROP TYPE IF EXISTS "CommunicationChannel";
DROP TYPE IF EXISTS "CommunicationType";
DROP TYPE IF EXISTS "CommunicationStatus";
DROP TYPE IF EXISTS "CommunicationProviderType";
DROP TYPE IF EXISTS "ReservationStatus";
DROP TYPE IF EXISTS "ReservationSource";
DROP TYPE IF EXISTS "WaitlistStatus";
DROP TYPE IF EXISTS "IndentStatus";
DROP TYPE IF EXISTS "ProductionBatchStatus";
DROP TYPE IF EXISTS "FranchiseSettlementStatus";

