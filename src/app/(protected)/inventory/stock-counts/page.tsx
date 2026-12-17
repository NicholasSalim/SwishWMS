import { ServerAlert } from "@/components/ui/server-alert";
import { canAccessInventoryTab } from "@/lib/navigation-access";
import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";
import { StockCountsClient } from "./stock-counts-client";

export default async function StockCountsPage() {
  const session = await requirePageSession();

  if (!canAccessInventoryTab(session.actor.permissions, "stock-counts")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses stock opname." />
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
