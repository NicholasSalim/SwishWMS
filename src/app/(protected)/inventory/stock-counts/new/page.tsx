import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { NewStockCountClient } from "./new-stock-count-client";

export default async function NewStockCountPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "stock_count:execute")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk membuat sesi stock opname.
      </Alert>
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor, { activeOnly: true });

  return <NewStockCountClient warehouses={warehouses} />;
}
