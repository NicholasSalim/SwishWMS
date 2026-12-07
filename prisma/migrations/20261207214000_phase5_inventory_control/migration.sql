-- CreateEnum
CREATE TYPE "StockCountType" AS ENUM ('FULL_OPNAME', 'CYCLE_COUNT');

-- CreateEnum
CREATE TYPE "StockCountStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'PENDING_REVIEW', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TransferScope" AS ENUM ('INTERNAL_BIN', 'INTER_WAREHOUSE');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('DRAFT', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReturnType" AS ENUM ('CUSTOMER_RETURN', 'SUPPLIER_RETURN');

-- CreateEnum
CREATE TYPE "ReturnStatus" AS ENUM ('REGISTERED', 'INSPECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReturnDisposition" AS ENUM ('RESTOCK_AVAILABLE', 'QUARANTINE', 'DAMAGED', 'SUPPLIER_RETURN', 'DISPOSAL');

-- AlterTable
ALTER TABLE "inventory_adjustments"
    ADD COLUMN "stock_count_id" TEXT,
    ADD COLUMN "rejection_reason" TEXT,
    ADD COLUMN "rejected_by_id" TEXT,
    ADD COLUMN "rejected_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "stock_counts" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "type" "StockCountType" NOT NULL DEFAULT 'CYCLE_COUNT',
    "is_blind" BOOLEAN NOT NULL DEFAULT true,
    "status" "StockCountStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "counted_by_id" TEXT,
    "approved_by_id" TEXT,
    "submitted_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_items" (
    "id" TEXT NOT NULL,
    "stock_count_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "stock_status" "StockStatus" NOT NULL DEFAULT 'AVAILABLE',
    "expected_qty" DECIMAL(18,6) NOT NULL,
    "counted_qty" DECIMAL(18,6),
    "recount_qty" DECIMAL(18,6),
    "variance_qty" DECIMAL(18,6),
    "needs_recount" BOOLEAN NOT NULL DEFAULT false,
    "investigation_note" TEXT,
    "counted_by_id" TEXT,
    "counted_at" TIMESTAMP(3),
    "recounted_by_id" TEXT,
    "recounted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_count_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_count_items_expected_non_negative" CHECK ("expected_qty" >= 0),
    CONSTRAINT "stock_count_items_counted_non_negative" CHECK ("counted_qty" IS NULL OR "counted_qty" >= 0),
    CONSTRAINT "stock_count_items_recount_non_negative" CHECK ("recount_qty" IS NULL OR "recount_qty" >= 0)
);

-- CreateTable
CREATE TABLE "internal_transfers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "scope" "TransferScope" NOT NULL DEFAULT 'INTERNAL_BIN',
    "from_warehouse_id" TEXT NOT NULL,
    "to_warehouse_id" TEXT NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "completed_by_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "internal_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "internal_transfer_items" (
    "id" TEXT NOT NULL,
    "transfer_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "from_location_id" TEXT NOT NULL,
    "to_location_id" TEXT NOT NULL,
    "from_status" "StockStatus" NOT NULL DEFAULT 'AVAILABLE',
    "to_status" "StockStatus" NOT NULL DEFAULT 'AVAILABLE',
    "qty_base" DECIMAL(18,6) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "internal_transfer_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "internal_transfer_items_qty_positive" CHECK ("qty_base" > 0)
);

-- CreateTable
CREATE TABLE "return_orders" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "type" "ReturnType" NOT NULL DEFAULT 'CUSTOMER_RETURN',
    "status" "ReturnStatus" NOT NULL DEFAULT 'REGISTERED',
    "sales_order_id" TEXT,
    "shipment_id" TEXT,
    "customer_id" TEXT,
    "supplier_id" TEXT,
    "receiving_location_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "inspected_by_id" TEXT,
    "inspected_at" TIMESTAMP(3),
    "completed_by_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "return_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_order_items" (
    "id" TEXT NOT NULL,
    "return_order_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "returned_base_qty" DECIMAL(18,6) NOT NULL,
    "disposition" "ReturnDisposition",
    "target_location_id" TEXT,
    "inspection_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "return_order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "return_order_items_qty_positive" CHECK ("returned_base_qty" > 0)
);

-- CreateIndex
CREATE INDEX "inventory_adjustments_stock_count_id_idx" ON "inventory_adjustments"("stock_count_id");

CREATE UNIQUE INDEX "stock_counts_code_key" ON "stock_counts"("code");
CREATE INDEX "stock_counts_warehouse_id_status_idx" ON "stock_counts"("warehouse_id", "status");
CREATE INDEX "stock_counts_created_at_idx" ON "stock_counts"("created_at");

CREATE UNIQUE INDEX "stock_count_items_stock_count_id_location_id_product_id_sto_key" ON "stock_count_items"("stock_count_id", "location_id", "product_id", "stock_status");
CREATE INDEX "stock_count_items_stock_count_id_idx" ON "stock_count_items"("stock_count_id");
CREATE INDEX "stock_count_items_location_id_product_id_idx" ON "stock_count_items"("location_id", "product_id");

CREATE UNIQUE INDEX "internal_transfers_code_key" ON "internal_transfers"("code");
CREATE INDEX "internal_transfers_from_warehouse_id_status_idx" ON "internal_transfers"("from_warehouse_id", "status");
CREATE INDEX "internal_transfers_to_warehouse_id_status_idx" ON "internal_transfers"("to_warehouse_id", "status");
CREATE INDEX "internal_transfers_created_at_idx" ON "internal_transfers"("created_at");

CREATE INDEX "internal_transfer_items_transfer_id_idx" ON "internal_transfer_items"("transfer_id");
CREATE INDEX "internal_transfer_items_product_id_idx" ON "internal_transfer_items"("product_id");

CREATE UNIQUE INDEX "return_orders_code_key" ON "return_orders"("code");
CREATE INDEX "return_orders_warehouse_id_status_idx" ON "return_orders"("warehouse_id", "status");
CREATE INDEX "return_orders_sales_order_id_idx" ON "return_orders"("sales_order_id");
CREATE INDEX "return_orders_created_at_idx" ON "return_orders"("created_at");

CREATE INDEX "return_order_items_return_order_id_idx" ON "return_order_items"("return_order_id");
CREATE INDEX "return_order_items_product_id_idx" ON "return_order_items"("product_id");

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_stock_count_id_fkey" FOREIGN KEY ("stock_count_id") REFERENCES "stock_counts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_rejected_by_id_fkey" FOREIGN KEY ("rejected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_counted_by_id_fkey" FOREIGN KEY ("counted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_stock_count_id_fkey" FOREIGN KEY ("stock_count_id") REFERENCES "stock_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_counted_by_id_fkey" FOREIGN KEY ("counted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_recounted_by_id_fkey" FOREIGN KEY ("recounted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "internal_transfers" ADD CONSTRAINT "internal_transfers_from_warehouse_id_fkey" FOREIGN KEY ("from_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "internal_transfers" ADD CONSTRAINT "internal_transfers_to_warehouse_id_fkey" FOREIGN KEY ("to_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "internal_transfers" ADD CONSTRAINT "internal_transfers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "internal_transfers" ADD CONSTRAINT "internal_transfers_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "internal_transfer_items" ADD CONSTRAINT "internal_transfer_items_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "internal_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "internal_transfer_items" ADD CONSTRAINT "internal_transfer_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "internal_transfer_items" ADD CONSTRAINT "internal_transfer_items_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "internal_transfer_items" ADD CONSTRAINT "internal_transfer_items_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_receiving_location_id_fkey" FOREIGN KEY ("receiving_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_inspected_by_id_fkey" FOREIGN KEY ("inspected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "return_orders" ADD CONSTRAINT "return_orders_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "return_order_items" ADD CONSTRAINT "return_order_items_return_order_id_fkey" FOREIGN KEY ("return_order_id") REFERENCES "return_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "return_order_items" ADD CONSTRAINT "return_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "return_order_items" ADD CONSTRAINT "return_order_items_target_location_id_fkey" FOREIGN KEY ("target_location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
