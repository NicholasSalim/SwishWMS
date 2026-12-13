-- Add updated_by_id to purchase_orders and sales_orders for full Separation of Duties tracking
-- so both the original creator and the last draft editor are prevented from self-approving.

ALTER TABLE "purchase_orders" ADD COLUMN "updated_by_id" TEXT;
ALTER TABLE "sales_orders" ADD COLUMN "updated_by_id" TEXT;

ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_updated_by_id_fkey"
  FOREIGN KEY ("updated_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "sales_orders"
  ADD CONSTRAINT "sales_orders_updated_by_id_fkey"
  FOREIGN KEY ("updated_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
