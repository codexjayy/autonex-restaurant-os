-- Phase 4B: Customer Communication & WhatsApp Engine Migration

DO $$ BEGIN
    CREATE TYPE "CommunicationChannel" AS ENUM ('WHATSAPP', 'SMS', 'EMAIL');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "CommunicationType" AS ENUM ('DIGITAL_RECEIPT', 'ORDER_READY', 'FEEDBACK_REQUEST', 'LOYALTY_UPDATE', 'RESERVATION_CONFIRMATION', 'STAFF_ALERT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "CommunicationStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'OPTED_OUT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "CommunicationProviderType" AS ENUM ('MOCK_SANDBOX', 'WATI', 'TWILIO', 'MSG91', 'META_CLOUD_API', 'RESEND');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create communication_configs table
CREATE TABLE IF NOT EXISTS "communication_configs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID,
    "provider" "CommunicationProviderType" NOT NULL DEFAULT 'MOCK_SANDBOX',
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_sandbox" BOOLEAN NOT NULL DEFAULT true,
    "whatsapp_provider" VARCHAR(60),
    "sms_provider" VARCHAR(60),
    "email_provider" VARCHAR(60),
    "api_key" VARCHAR(255),
    "api_endpoint" VARCHAR(255),
    "sender_number" VARCHAR(60),
    "templates_config" JSONB,
    "auto_send_digital_bill" BOOLEAN NOT NULL DEFAULT true,
    "auto_send_order_ready" BOOLEAN NOT NULL DEFAULT true,
    "auto_send_feedback" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "communication_configs_pkey" PRIMARY KEY ("id")
);

-- Create communication_logs table
CREATE TABLE IF NOT EXISTS "communication_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID,
    "channel" "CommunicationChannel" NOT NULL,
    "type" "CommunicationType" NOT NULL,
    "recipient_phone" VARCHAR(30),
    "recipient_phone_masked" VARCHAR(30) NOT NULL,
    "recipient_email" VARCHAR(160),
    "status" "CommunicationStatus" NOT NULL DEFAULT 'QUEUED',
    "template_name" VARCHAR(80) NOT NULL,
    "message_body" TEXT NOT NULL,
    "provider_message_id" VARCHAR(120),
    "error_details" VARCHAR(500),
    "metadata_json" JSONB,
    "sent_at" TIMESTAMPTZ,
    "delivered_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "communication_logs_pkey" PRIMARY KEY ("id")
);

-- Create customer_consents table
CREATE TABLE IF NOT EXISTS "customer_consents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "phone" VARCHAR(30) NOT NULL,
    "whatsapp_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "sms_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "opt_in_source" VARCHAR(60) NOT NULL DEFAULT 'QR_MENU',
    "opted_out_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_consents_pkey" PRIMARY KEY ("id")
);

-- Unique indexes and performance indexes
CREATE UNIQUE INDEX IF NOT EXISTS "communication_configs_tenant_id_outlet_id_key" ON "communication_configs"("tenant_id", "outlet_id");
CREATE INDEX IF NOT EXISTS "communication_configs_tenant_id_is_enabled_idx" ON "communication_configs"("tenant_id", "is_enabled");

CREATE INDEX IF NOT EXISTS "communication_logs_tenant_id_created_at_idx" ON "communication_logs"("tenant_id", "created_at");
CREATE INDEX IF NOT EXISTS "communication_logs_tenant_id_status_idx" ON "communication_logs"("tenant_id", "status");
CREATE INDEX IF NOT EXISTS "communication_logs_tenant_id_recipient_phone_idx" ON "communication_logs"("tenant_id", "recipient_phone");

CREATE UNIQUE INDEX IF NOT EXISTS "customer_consents_tenant_id_phone_key" ON "customer_consents"("tenant_id", "phone");
CREATE INDEX IF NOT EXISTS "customer_consents_tenant_id_phone_idx" ON "customer_consents"("tenant_id", "phone");

-- Foreign key constraints
DO $$ BEGIN
    ALTER TABLE "communication_configs" ADD CONSTRAINT "communication_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "communication_configs" ADD CONSTRAINT "communication_configs_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "customer_consents" ADD CONSTRAINT "customer_consents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

