-- CreateEnum
CREATE TYPE "DeliveryOrderStatus" AS ENUM ('OPEN', 'PICKING', 'PICKED', 'CHECKING', 'PACKED', 'DISPATCHED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PickingTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('STAGED', 'DISPATCHED', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PodStatus" AS ENUM ('DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED');

-- CreateTable
CREATE TABLE "delivery_orders" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "sales_order_id" TEXT NOT NULL,
    "staging_location_id" TEXT NOT NULL,
    "status" "DeliveryOrderStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "checked_by_id" TEXT,
    "checked_at" TIMESTAMP(3),
    "packed_by_id" TEXT,
    "packed_at" TIMESTAMP(3),
    "dispatched_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_order_items" (
    "id" TEXT NOT NULL,
    "delivery_order_id" TEXT NOT NULL,
    "sales_order_item_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "requested_base_qty" DECIMAL(18,6) NOT NULL,
    "picked_base_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "checked_base_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "packed_base_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "dispatched_base_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "delivery_order_items_requested_positive" CHECK ("requested_base_qty" > 0),
    CONSTRAINT "delivery_order_items_picked_non_negative" CHECK ("picked_base_qty" >= 0),
    CONSTRAINT "delivery_order_items_checked_non_negative" CHECK ("checked_base_qty" >= 0),
    CONSTRAINT "delivery_order_items_packed_non_negative" CHECK ("packed_base_qty" >= 0),
    CONSTRAINT "delivery_order_items_dispatched_non_negative" CHECK ("dispatched_base_qty" >= 0)
);

-- CreateTable
CREATE TABLE "picking_tasks" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "delivery_order_id" TEXT NOT NULL,
    "delivery_order_item_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "from_location_id" TEXT NOT NULL,
    "to_location_id" TEXT NOT NULL,
    "reservation_id" TEXT,
    "required_base_qty" DECIMAL(18,6) NOT NULL,
    "picked_base_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "status" "PickingTaskStatus" NOT NULL DEFAULT 'PENDING',
    "assigned_to_id" TEXT,
    "picked_by_id" TEXT,
    "picked_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "picking_tasks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "picking_tasks_required_positive" CHECK ("required_base_qty" > 0),
    CONSTRAINT "picking_tasks_picked_non_negative" CHECK ("picked_base_qty" >= 0)
);

-- CreateTable
CREATE TABLE "packages" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "delivery_order_id" TEXT NOT NULL,
    "weight_kg" DECIMAL(10,3) NOT NULL,
    "length_cm" DECIMAL(10,2),
    "width_cm" DECIMAL(10,2),
    "height_cm" DECIMAL(10,2),
    "notes" TEXT,
    "packed_by_id" TEXT NOT NULL,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "packages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "packages_weight_positive" CHECK ("weight_kg" > 0)
);

-- CreateTable
CREATE TABLE "package_items" (
    "id" TEXT NOT NULL,
    "package_id" TEXT NOT NULL,
    "delivery_order_item_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "qty_base" DECIMAL(18,6) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "package_items_qty_positive" CHECK ("qty_base" > 0)
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "surat_jalan_code" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "delivery_order_id" TEXT NOT NULL,
    "dispatch_location_id" TEXT,
    "carrier_name" TEXT,
    "vehicle_number" TEXT,
    "driver_name" TEXT,
    "driver_phone" TEXT,
    "tracking_number" TEXT,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'STAGED',
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "dispatched_by_id" TEXT,
    "dispatched_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proofs_of_delivery" (
    "id" TEXT NOT NULL,
    "shipment_id" TEXT NOT NULL,
    "status" "PodStatus" NOT NULL DEFAULT 'DELIVERED',
    "recipient_name" TEXT NOT NULL,
    "recipient_title" TEXT,
    "received_at" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "recorded_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proofs_of_delivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_orders_code_key" ON "delivery_orders"("code");
CREATE INDEX "delivery_orders_warehouse_id_status_idx" ON "delivery_orders"("warehouse_id", "status");
CREATE INDEX "delivery_orders_sales_order_id_idx" ON "delivery_orders"("sales_order_id");
CREATE INDEX "delivery_orders_created_at_idx" ON "delivery_orders"("created_at");

CREATE UNIQUE INDEX "delivery_order_items_delivery_order_id_sales_order_item_id_key" ON "delivery_order_items"("delivery_order_id", "sales_order_item_id");
CREATE INDEX "delivery_order_items_delivery_order_id_idx" ON "delivery_order_items"("delivery_order_id");
CREATE INDEX "delivery_order_items_sales_order_item_id_idx" ON "delivery_order_items"("sales_order_item_id");
CREATE INDEX "delivery_order_items_product_id_idx" ON "delivery_order_items"("product_id");

CREATE UNIQUE INDEX "picking_tasks_code_key" ON "picking_tasks"("code");
CREATE INDEX "picking_tasks_warehouse_id_status_idx" ON "picking_tasks"("warehouse_id", "status");
CREATE INDEX "picking_tasks_delivery_order_id_idx" ON "picking_tasks"("delivery_order_id");
CREATE INDEX "picking_tasks_reservation_id_idx" ON "picking_tasks"("reservation_id");
CREATE INDEX "picking_tasks_product_id_idx" ON "picking_tasks"("product_id");
CREATE INDEX "picking_tasks_created_at_idx" ON "picking_tasks"("created_at");

CREATE UNIQUE INDEX "packages_code_key" ON "packages"("code");
CREATE INDEX "packages_warehouse_id_idx" ON "packages"("warehouse_id");
CREATE INDEX "packages_delivery_order_id_idx" ON "packages"("delivery_order_id");

CREATE UNIQUE INDEX "package_items_package_id_delivery_order_item_id_key" ON "package_items"("package_id", "delivery_order_item_id");
CREATE INDEX "package_items_package_id_idx" ON "package_items"("package_id");
CREATE INDEX "package_items_delivery_order_item_id_idx" ON "package_items"("delivery_order_item_id");

CREATE UNIQUE INDEX "shipments_code_key" ON "shipments"("code");
CREATE UNIQUE INDEX "shipments_surat_jalan_code_key" ON "shipments"("surat_jalan_code");
CREATE UNIQUE INDEX "shipments_delivery_order_id_key" ON "shipments"("delivery_order_id");
CREATE INDEX "shipments_warehouse_id_status_idx" ON "shipments"("warehouse_id", "status");
CREATE INDEX "shipments_created_at_idx" ON "shipments"("created_at");

CREATE UNIQUE INDEX "proofs_of_delivery_shipment_id_key" ON "proofs_of_delivery"("shipment_id");

-- AddForeignKey
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_staging_location_id_fkey" FOREIGN KEY ("staging_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_checked_by_id_fkey" FOREIGN KEY ("checked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "delivery_orders" ADD CONSTRAINT "delivery_orders_packed_by_id_fkey" FOREIGN KEY ("packed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "delivery_order_items" ADD CONSTRAINT "delivery_order_items_delivery_order_id_fkey" FOREIGN KEY ("delivery_order_id") REFERENCES "delivery_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_order_items" ADD CONSTRAINT "delivery_order_items_sales_order_item_id_fkey" FOREIGN KEY ("sales_order_item_id") REFERENCES "sales_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "delivery_order_items" ADD CONSTRAINT "delivery_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_delivery_order_id_fkey" FOREIGN KEY ("delivery_order_id") REFERENCES "delivery_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_delivery_order_item_id_fkey" FOREIGN KEY ("delivery_order_item_id") REFERENCES "delivery_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "picking_tasks" ADD CONSTRAINT "picking_tasks_picked_by_id_fkey" FOREIGN KEY ("picked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "packages" ADD CONSTRAINT "packages_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "packages" ADD CONSTRAINT "packages_delivery_order_id_fkey" FOREIGN KEY ("delivery_order_id") REFERENCES "delivery_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "packages" ADD CONSTRAINT "packages_packed_by_id_fkey" FOREIGN KEY ("packed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "package_items" ADD CONSTRAINT "package_items_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "package_items" ADD CONSTRAINT "package_items_delivery_order_item_id_fkey" FOREIGN KEY ("delivery_order_item_id") REFERENCES "delivery_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "package_items" ADD CONSTRAINT "package_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_delivery_order_id_fkey" FOREIGN KEY ("delivery_order_id") REFERENCES "delivery_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_dispatch_location_id_fkey" FOREIGN KEY ("dispatch_location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_dispatched_by_id_fkey" FOREIGN KEY ("dispatched_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "proofs_of_delivery" ADD CONSTRAINT "proofs_of_delivery_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "proofs_of_delivery" ADD CONSTRAINT "proofs_of_delivery_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
