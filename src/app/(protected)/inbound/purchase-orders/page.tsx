import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { PurchaseOrdersClient } from "./purchase-orders-client";

export default async function PurchaseOrdersPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "po:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses Purchase Order.
      </Alert>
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
