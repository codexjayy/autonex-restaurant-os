-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'NO_SHOW', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReservationSource" AS ENUM ('WALK_IN', 'PHONE', 'WEBSITE', 'POS', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'NOTIFIED', 'SEATED', 'LEFT', 'CANCELLED');

-- CreateTable
CREATE TABLE "reservations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "customer_id" UUID,
    "table_id" UUID,
    "confirmation_code" VARCHAR(20) NOT NULL,
    "guest_name" VARCHAR(100) NOT NULL,
    "guest_phone" VARCHAR(30) NOT NULL,
    "guest_phone_masked" VARCHAR(30) NOT NULL,
    "guest_email" VARCHAR(255),
    "party_size" INTEGER NOT NULL,
    "reservation_date" DATE NOT NULL,
    "start_time" TIMESTAMPTZ NOT NULL,
    "end_time" TIMESTAMPTZ NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'PENDING',
    "source" "ReservationSource" NOT NULL DEFAULT 'POS',
    "special_requests" VARCHAR(500),
    "internal_notes" VARCHAR(500),
    "seated_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "cancelled_at" TIMESTAMPTZ,
    "cancelled_reason" VARCHAR(300),
    "no_show_marked_at" TIMESTAMPTZ,
    "dining_session_id" UUID,
    "created_by_membership_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waitlist_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "outlet_id" UUID NOT NULL,
    "customer_id" UUID,
    "guest_name" VARCHAR(100) NOT NULL,
    "guest_phone" VARCHAR(30) NOT NULL,
    "guest_phone_masked" VARCHAR(30) NOT NULL,
    "party_size" INTEGER NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "queue_position" INTEGER NOT NULL,
    "estimated_wait_minutes" INTEGER,
    "preferred_section" VARCHAR(60),
    "special_requests" VARCHAR(500),
    "notified_at" TIMESTAMPTZ,
    "seated_at" TIMESTAMPTZ,
    "seated_table_id" UUID,
    "left_at" TIMESTAMPTZ,
    "cancelled_at" TIMESTAMPTZ,
    "added_by_membership_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reservations_tenant_id_confirmation_code_key" ON "reservations"("tenant_id", "confirmation_code");

-- CreateIndex
CREATE INDEX "reservations_tenant_id_outlet_id_reservation_date_status_idx" ON "reservations"("tenant_id", "outlet_id", "reservation_date", "status");

-- CreateIndex
CREATE INDEX "reservations_tenant_id_outlet_id_table_id_start_time_end_ti_idx" ON "reservations"("tenant_id", "outlet_id", "table_id", "start_time", "end_time");

-- CreateIndex
CREATE INDEX "reservations_tenant_id_guest_phone_idx" ON "reservations"("tenant_id", "guest_phone");

-- CreateIndex
CREATE INDEX "waitlist_entries_tenant_id_outlet_id_status_queue_position_idx" ON "waitlist_entries"("tenant_id", "outlet_id", "status", "queue_position");

-- CreateIndex
CREATE INDEX "waitlist_entries_tenant_id_guest_phone_idx" ON "waitlist_entries"("tenant_id", "guest_phone");

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "restaurant_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_seated_table_id_fkey" FOREIGN KEY ("seated_table_id") REFERENCES "restaurant_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

