import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { DeliveryOrdersClient } from "./delivery-orders-client";

export default async function DeliveryOrdersPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "so:read") ||
    hasPermission(session.actor, "do:manage") ||
    hasPermission(session.actor, "picking:execute") ||
    hasPermission(session.actor, "checking:verify") ||
    hasPermission(session.actor, "packing:execute") ||
    hasPermission(session.actor, "dispatch:post");

  if (!canRead) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses Delivery Order." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <DeliveryOrdersClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "do:manage")}
    />
  );
}
