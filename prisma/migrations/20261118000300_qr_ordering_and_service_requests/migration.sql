-- AutoNex Restaurant OS — QR Digital Menu, Frictionless Ordering & Service Requests
-- Idempotent, non-destructive migration

-- 1. Create Enums if not exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ServiceRequestType') THEN
    CREATE TYPE "ServiceRequestType" AS ENUM (
      'CALL_WAITER',
      'WATER',
      'BILL',
      'EXTRA_PLATES',
      'EXTRA_CUTLERY',
      'NAPKINS',
      'CLEANING',
      'OTHER'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ServiceRequestStatus') THEN
    CREATE TYPE "ServiceRequestStatus" AS ENUM (
      'NEW',
      'ACCEPTED',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED'
    );
  END IF;
END
$$;

-- 2. Alter Table: outlet_settings
ALTER TABLE "outlet_settings"
  ADD COLUMN IF NOT EXISTS "qr_ordering_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "service_requests_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "default_language" VARCHAR(10) NOT NULL DEFAULT 'en';

-- 3. Create Table: service_requests
CREATE TABLE IF NOT EXISTS "service_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "table_id" UUID NOT NULL,
  "session_id" UUID,
  "guest_id" UUID,
  "type" "ServiceRequestType" NOT NULL,
  "status" "ServiceRequestStatus" NOT NULL DEFAULT 'NEW',
  "custom_message" VARCHAR(255),
  "assigned_to_membership_id" UUID,
  "resolved_by_membership_id" UUID,
  "accepted_at" TIMESTAMPTZ,
  "resolved_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "service_requests_pkey" PRIMARY KEY ("id")
);

-- Foreign keys
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_tenant_id_fkey') THEN
    ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_outlet_id_fkey') THEN
    ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_outlet_id_fkey"
      FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_table_id_fkey') THEN
    ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_table_id_fkey"
      FOREIGN KEY ("table_id") REFERENCES "restaurant_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_session_id_fkey') THEN
    ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_session_id_fkey"
      FOREIGN KEY ("session_id") REFERENCES "dining_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_guest_id_fkey') THEN
    ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_guest_id_fkey"
      FOREIGN KEY ("guest_id") REFERENCES "session_guests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_assigned_to_membership_id_fkey') THEN
    ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_assigned_to_membership_id_fkey"
      FOREIGN KEY ("assigned_to_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_resolved_by_membership_id_fkey') THEN
    ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_resolved_by_membership_id_fkey"
      FOREIGN KEY ("resolved_by_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- Indexes
CREATE INDEX IF NOT EXISTS "service_requests_tenant_id_outlet_id_status_created_at_idx"
  ON "service_requests"("tenant_id", "outlet_id", "status", "created_at");

CREATE INDEX IF NOT EXISTS "service_requests_tenant_id_outlet_id_table_id_status_idx"
  ON "service_requests"("tenant_id", "outlet_id", "table_id", "status");

-- 4. Enable and Force Row Level Security (RLS) on service_requests
ALTER TABLE "service_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_service_requests ON "service_requests";
CREATE POLICY tenant_isolation_service_requests ON "service_requests"
  FOR ALL TO autonex_app
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- 5. Grant permissions to application and admin database roles
GRANT SELECT, INSERT, UPDATE, DELETE ON "service_requests" TO autonex_app, autonex_admin;

