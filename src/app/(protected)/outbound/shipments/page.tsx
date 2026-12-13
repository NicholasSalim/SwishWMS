import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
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
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses pengiriman.
      </Alert>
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
