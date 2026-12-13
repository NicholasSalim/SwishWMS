import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { ShipmentsClient } from "./shipments-client";

export default async function ShipmentsPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "dispatch:post") ||
    hasPermission(session.actor, "so:read") ||
    hasPermission(session.actor, "do:manage");

  if (!canRead) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses pengiriman." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <ShipmentsClient
      warehouses={warehouses}
      canDispatch={hasPermission(session.actor, "dispatch:post")}
    />
  );
}
