import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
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
      <ServerAlert message="Anda tidak memiliki izin untuk melihat kedatangan barang masuk." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <DeliveriesClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "inbound_delivery:manage")}
      canExecuteReceiving={hasPermission(session.actor, "receiving:execute")}
    />
  );
}
