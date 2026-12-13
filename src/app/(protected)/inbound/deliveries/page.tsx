import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { DeliveriesClient } from "./deliveries-client";

export default async function InboundDeliveriesPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "po:read") ||
    hasPermission(session.actor, "inbound_delivery:manage") ||
    hasPermission(session.actor, "receiving:execute");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk melihat kedatangan barang masuk.
      </Alert>
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <DeliveriesClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "inbound_delivery:manage")}
    />
  );
}
