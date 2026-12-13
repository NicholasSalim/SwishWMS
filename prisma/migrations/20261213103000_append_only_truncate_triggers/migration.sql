-- Harden append-only trigger function search_path and block TRUNCATE on
-- append-only audit_logs and inventory_movements tables.

CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % operations are not permitted.', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_prevent_truncate ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_prevent_truncate
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_inventory_movements_prevent_truncate ON public.inventory_movements;
CREATE TRIGGER trg_inventory_movements_prevent_truncate
  BEFORE TRUNCATE ON public.inventory_movements
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_append_only_mutation();
