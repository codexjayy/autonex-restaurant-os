-- Phase 1, Step 2: Harden PostgreSQL Row-Level Security (RLS) for remaining tenant-scoped tables
DO $$
DECLARE
  tbl TEXT;
  rls_tables TEXT[] := ARRAY[
    'central_kitchen_indents',
    'central_kitchen_indent_items',
    'production_batches',
    'outlet_menu_overrides',
    'franchise_settlements'
  ];
BEGIN
  FOREACH tbl IN ARRAY rls_tables LOOP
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

