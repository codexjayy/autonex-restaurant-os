-- AlterTable
ALTER TABLE "restaurant_tables" ADD COLUMN "assigned_waiter_id" UUID;

-- AddForeignKey
ALTER TABLE "restaurant_tables" ADD CONSTRAINT "restaurant_tables_assigned_waiter_id_fkey" FOREIGN KEY ("assigned_waiter_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "restaurant_tables_tenant_id_outlet_id_assigned_waiter_id_idx" ON "restaurant_tables"("tenant_id", "outlet_id", "assigned_waiter_id");

