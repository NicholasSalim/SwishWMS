import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { SalesOrdersClient } from "./sales-orders-client";

export default async function SalesOrdersPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "so:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses Sales Order." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <SalesOrdersClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "so:manage")}
    />
  );
}
