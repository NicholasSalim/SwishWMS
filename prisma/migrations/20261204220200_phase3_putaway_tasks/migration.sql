-- CreateEnum
CREATE TYPE "PutawayStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "putaway_tasks" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "grn_id" TEXT,
    "product_id" TEXT NOT NULL,
    "from_location_id" TEXT NOT NULL,
    "to_location_id" TEXT,
    "expected_qty" DECIMAL(18,6) NOT NULL,
    "putaway_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "status" "PutawayStatus" NOT NULL DEFAULT 'PENDING',
    "assigned_to_id" TEXT,
    "completed_by_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "putaway_tasks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "putaway_tasks_expected_qty_positive" CHECK ("expected_qty" > 0),
    CONSTRAINT "putaway_tasks_putaway_qty_non_negative" CHECK ("putaway_qty" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "putaway_tasks_code_key" ON "putaway_tasks"("code");

-- CreateIndex
CREATE INDEX "putaway_tasks_warehouse_id_status_idx" ON "putaway_tasks"("warehouse_id", "status");

-- CreateIndex
CREATE INDEX "putaway_tasks_grn_id_idx" ON "putaway_tasks"("grn_id");

-- CreateIndex
CREATE INDEX "putaway_tasks_product_id_idx" ON "putaway_tasks"("product_id");

-- CreateIndex
CREATE INDEX "putaway_tasks_created_at_idx" ON "putaway_tasks"("created_at");

-- AddForeignKey
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "goods_receipt_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
