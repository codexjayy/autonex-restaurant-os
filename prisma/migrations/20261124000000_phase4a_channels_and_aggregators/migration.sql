-- Phase 4A: Online Ordering & Aggregator Channel Engine Migration

DO $$ BEGIN
    CREATE TYPE "OrderChannel" AS ENUM ('DINE_IN_QR', 'POS', 'DIRECT_ONLINE', 'ZOMATO', 'SWIGGY', 'ONDC', 'MAGICPIN');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "ChannelOrderStatus" AS ENUM ('PLACED', 'ACCEPTED', 'REJECTED', 'PREPARING', 'READY_FOR_PICKUP', 'DISPATCHED', 'DELIVERED', 'CANCELLED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Alter orders table
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "channel" "OrderChannel" NOT NULL DEFAULT 'POS';
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "channel_order_status" "ChannelOrderStatus";
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "channel_order_id" VARCHAR(120);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "channel_commission_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "channel_gst_on_commission_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "channel_tcs_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "channel_net_payout_paise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "prep_time_minutes" INTEGER;

-- Create channel_integrations table
CREATE TABLE IF NOT EXISTS "channel_integrations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "channel" "OrderChannel" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "is_sandbox" BOOLEAN NOT NULL DEFAULT true,
    "merchant_id" VARCHAR(120),
    "api_key" VARCHAR(255),
    "webhook_secret" VARCHAR(255),
    "commission_rate_bps" INTEGER NOT NULL DEFAULT 1800,
    "auto_accept_orders" BOOLEAN NOT NULL DEFAULT false,
    "default_prep_minutes" INTEGER NOT NULL DEFAULT 20,
    "metadata_json" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "channel_integrations_pkey" PRIMARY KEY ("id")
);

-- Indexes and constraints
CREATE UNIQUE INDEX IF NOT EXISTS "channel_integrations_tenant_id_outlet_id_channel_key" ON "channel_integrations"("tenant_id", "outlet_id", "channel");
CREATE INDEX IF NOT EXISTS "channel_integrations_tenant_id_outlet_id_is_enabled_idx" ON "channel_integrations"("tenant_id", "outlet_id", "is_enabled");

DO $$ BEGIN
    ALTER TABLE "channel_integrations" ADD CONSTRAINT "channel_integrations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "channel_integrations" ADD CONSTRAINT "channel_integrations_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

