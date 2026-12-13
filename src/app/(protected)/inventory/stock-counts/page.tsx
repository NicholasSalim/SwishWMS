import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { StockCountsClient } from "./stock-counts-client";

export default async function StockCountsPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "inventory:read") ||
    hasPermission(session.actor, "stock_count:execute") ||
    hasPermission(session.actor, "stock_count:approve");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses stock opname.
      </Alert>
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <StockCountsClient
      warehouses={warehouses}
      canExecute={hasPermission(session.actor, "stock_count:execute")}
    />
  );
}
