import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { PurchaseOrdersClient } from "./purchase-orders-client";

export default async function PurchaseOrdersPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "po:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses Purchase Order." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <PurchaseOrdersClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "po:manage")}
    />
  );
}
