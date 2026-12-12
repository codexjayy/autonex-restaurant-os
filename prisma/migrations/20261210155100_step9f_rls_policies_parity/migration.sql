-- ORDINO Step 9F — Issue 2: Fresh Database RLS Policies Parity
-- Ensures all 19 remaining tenant-scoped tables (including V1 billing, payments,
-- refunds, webhook_events, and manager_approvals) receive ENABLE + FORCE ROW LEVEL
-- SECURITY and strict tenant isolation policies automatically during `prisma migrate deploy`,
-- without requiring a separate manual execution of `prisma/rls-policies.sql`.
-- Safe and idempotent on both fresh databases and existing databases.

-- 1. Ensure runtime grants on all current public tables and sequences for autonex_app / autonex_admin
GRANT USAGE ON SCHEMA public TO autonex_app, autonex_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO autonex_app, autonex_admin;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO autonex_app, autonex_admin;

-- 2. Strict non-null tenant_id isolation policies (18 tables)
DO $$
DECLARE
  tbl TEXT;
  strict_rls_tables TEXT[] := ARRAY[
    'bills',
    'bill_lines',
    'payment_attempts',
    'payment_allocations',
    'refunds',
    'cash_drawer_sessions',
    'cash_movements',
    'z_reports',
    'customers',
    'customer_loyalty_ledgers',
    'loyalty_program_configs',
    'coupons',
    'coupon_redemptions',
    'customer_feedbacks',
    'daily_token_sequences',
    'manager_approvals',
    'food_waste_logs',
    'printer_devices'
  ];
BEGIN
  FOREACH tbl IN ARRAY strict_rls_tables LOOP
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

-- 3. Nullable tenant_id isolation policy for webhook_events (1 table)
ALTER TABLE "webhook_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_webhook_events ON "webhook_events";
CREATE POLICY tenant_isolation_webhook_events ON "webhook_events"
  FOR ALL TO autonex_app
  USING (
    tenant_id IS NOT NULL
    AND tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id IS NOT NULL
    AND tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

