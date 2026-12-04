-- CreateEnum
CREATE TYPE "LocationLevel" AS ENUM ('ZONE', 'AISLE', 'RACK', 'SHELF', 'BIN');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('RECEIVING', 'STORAGE', 'QUARANTINE', 'STAGING', 'DISPATCH', 'DAMAGED');

-- CreateTable
CREATE TABLE "locations" (
    "id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "parent_id" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" "LocationLevel" NOT NULL,
    "type" "LocationType" NOT NULL DEFAULT 'STORAGE',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "locations_warehouse_id_parent_id_idx" ON "locations"("warehouse_id", "parent_id");

-- CreateIndex
CREATE INDEX "locations_warehouse_id_level_idx" ON "locations"("warehouse_id", "level");

-- CreateIndex
CREATE INDEX "locations_warehouse_id_type_idx" ON "locations"("warehouse_id", "type");

-- CreateIndex
CREATE INDEX "locations_warehouse_id_is_active_idx" ON "locations"("warehouse_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "locations_warehouse_id_code_key" ON "locations"("warehouse_id", "code");

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
