-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PrinterConnectionType" AS ENUM ('BROWSER', 'NETWORK', 'USB', 'BLUETOOTH');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PaperWidth" AS ENUM ('WIDTH_58MM', 'WIDTH_80MM');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PrinterStation" AS ENUM ('ALL', 'MAIN_KITCHEN', 'BAR', 'BAKERY', 'DESSERTS', 'BILLING');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "printer_devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "connection_type" "PrinterConnectionType" NOT NULL DEFAULT 'BROWSER',
    "ip_address" VARCHAR(60),
    "port" INTEGER NOT NULL DEFAULT 9100,
    "paper_width" "PaperWidth" NOT NULL DEFAULT 'WIDTH_80MM',
    "station" "PrinterStation" NOT NULL DEFAULT 'BILLING',
    "is_default_receipt" BOOLEAN NOT NULL DEFAULT false,
    "is_default_kot" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata_json" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "printer_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "printer_devices_tenant_id_outlet_id_idx" ON "printer_devices"("tenant_id", "outlet_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "printer_devices_tenant_id_station_idx" ON "printer_devices"("tenant_id", "station");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "printer_devices" ADD CONSTRAINT "printer_devices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "printer_devices" ADD CONSTRAINT "printer_devices_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
