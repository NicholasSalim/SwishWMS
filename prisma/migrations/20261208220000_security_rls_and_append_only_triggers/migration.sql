-- Security Hardening Migration:
-- 1. Enable Row-Level Security (RLS) on all Phase 2–5 operational tables
--    (defense-in-depth: blocks Supabase public anon/authenticated PostgREST access,
--    matching Phase 1's RLS policy).
-- 2. Enforce append-only immutability on audit_logs and inventory_movements
--    at the PostgreSQL layer via BEFORE UPDATE OR DELETE triggers.

-- ============================================================================
-- 1. Row-Level Security on Phase 2–5 Tables (36 tables)
-- ============================================================================
ALTER TABLE "locations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_uom_conversions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_barcodes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "suppliers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "document_sequences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_balances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_reservations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_adjustments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_adjustment_items" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "purchase_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inbound_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "receivings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "receiving_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "goods_receipt_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "discrepancies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "putaway_tasks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "sales_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sales_order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "delivery_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "delivery_order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "picking_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "packages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "package_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shipments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "proofs_of_delivery" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "stock_counts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_count_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "internal_transfers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "internal_transfer_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "return_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "return_order_items" ENABLE ROW LEVEL SECURITY;

-- Revoke public PostgREST role privileges when running on Supabase Postgres
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
  END IF;
END
$$;

-- ============================================================================
-- 2. Database-level Append-Only Enforcement on audit_logs & inventory_movements
-- ============================================================================
CREATE OR REPLACE FUNCTION "prevent_append_only_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % operations are prohibited.', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_audit_logs_append_only" ON "audit_logs";
CREATE TRIGGER "trg_audit_logs_append_only"
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW
EXECUTE FUNCTION "prevent_append_only_mutation"();

DROP TRIGGER IF EXISTS "trg_inventory_movements_append_only" ON "inventory_movements";
CREATE TRIGGER "trg_inventory_movements_append_only"
BEFORE UPDATE OR DELETE ON "inventory_movements"
FOR EACH ROW
EXECUTE FUNCTION "prevent_append_only_mutation"();
