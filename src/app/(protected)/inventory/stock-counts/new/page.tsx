import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { NewStockCountClient } from "./new-stock-count-client";

export default async function NewStockCountPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "stock_count:execute")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk membuat sesi stock opname." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor, { activeOnly: true });

  return <NewStockCountClient warehouses={warehouses} />;
}
