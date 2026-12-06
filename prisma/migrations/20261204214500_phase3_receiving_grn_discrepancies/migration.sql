-- CreateEnum
CREATE TYPE "ReceivingStatus" AS ENUM ('IN_PROGRESS', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DiscrepancyType" AS ENUM ('SHORTAGE', 'EXCESS', 'DAMAGED', 'WRONG_ITEM');

-- CreateEnum
CREATE TYPE "DiscrepancyStatus" AS ENUM ('OPEN', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "receivings" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "inbound_delivery_id" TEXT NOT NULL,
    "receiving_location_id" TEXT NOT NULL,
    "quarantine_location_id" TEXT,
    "status" "ReceivingStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "notes" TEXT,
    "received_by_id" TEXT NOT NULL,
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "receivings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiving_items" (
    "id" TEXT NOT NULL,
    "receiving_id" TEXT NOT NULL,
    "purchase_order_item_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "expected_base_qty" DECIMAL(18,6) NOT NULL,
    "good_base_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "quarantine_base_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "receiving_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "receiving_items_expected_non_negative" CHECK ("expected_base_qty" >= 0),
    CONSTRAINT "receiving_items_good_non_negative" CHECK ("good_base_qty" >= 0),
    CONSTRAINT "receiving_items_quarantine_non_negative" CHECK ("quarantine_base_qty" >= 0)
);

-- CreateTable
CREATE TABLE "goods_receipt_notes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "receiving_id" TEXT NOT NULL,
    "confirmed_by_id" TEXT NOT NULL,
    "confirmed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "goods_receipt_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discrepancies" (
    "id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "receiving_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "type" "DiscrepancyType" NOT NULL,
    "expected_qty" DECIMAL(18,6) NOT NULL,
    "actual_qty" DECIMAL(18,6) NOT NULL,
    "status" "DiscrepancyStatus" NOT NULL DEFAULT 'OPEN',
    "description" TEXT NOT NULL,
    "resolution_note" TEXT,
    "reported_by_id" TEXT NOT NULL,
    "resolved_by_id" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "discrepancies_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "discrepancies_sod_resolver_neq_reporter" CHECK ("resolved_by_id" IS NULL OR "resolved_by_id" <> "reported_by_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "receivings_code_key" ON "receivings"("code");

-- CreateIndex
CREATE INDEX "receivings_warehouse_id_status_idx" ON "receivings"("warehouse_id", "status");

-- CreateIndex
CREATE INDEX "receivings_inbound_delivery_id_idx" ON "receivings"("inbound_delivery_id");

-- CreateIndex
CREATE INDEX "receivings_created_at_idx" ON "receivings"("created_at");

-- CreateIndex
CREATE INDEX "receiving_items_receiving_id_idx" ON "receiving_items"("receiving_id");

-- CreateIndex
CREATE INDEX "receiving_items_product_id_idx" ON "receiving_items"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "receiving_items_receiving_id_purchase_order_item_id_key" ON "receiving_items"("receiving_id", "purchase_order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipt_notes_code_key" ON "goods_receipt_notes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipt_notes_receiving_id_key" ON "goods_receipt_notes"("receiving_id");

-- CreateIndex
CREATE INDEX "goods_receipt_notes_warehouse_id_confirmed_at_idx" ON "goods_receipt_notes"("warehouse_id", "confirmed_at");

-- CreateIndex
CREATE INDEX "discrepancies_warehouse_id_status_idx" ON "discrepancies"("warehouse_id", "status");

-- CreateIndex
CREATE INDEX "discrepancies_receiving_id_idx" ON "discrepancies"("receiving_id");

-- CreateIndex
CREATE INDEX "discrepancies_created_at_idx" ON "discrepancies"("created_at");

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_inbound_delivery_id_fkey" FOREIGN KEY ("inbound_delivery_id") REFERENCES "inbound_deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_receiving_location_id_fkey" FOREIGN KEY ("receiving_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_quarantine_location_id_fkey" FOREIGN KEY ("quarantine_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_items" ADD CONSTRAINT "receiving_items_receiving_id_fkey" FOREIGN KEY ("receiving_id") REFERENCES "receivings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_items" ADD CONSTRAINT "receiving_items_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_items" ADD CONSTRAINT "receiving_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_receiving_id_fkey" FOREIGN KEY ("receiving_id") REFERENCES "receivings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_receiving_id_fkey" FOREIGN KEY ("receiving_id") REFERENCES "receivings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_reported_by_id_fkey" FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
