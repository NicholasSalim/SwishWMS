import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { AdjustmentsClient } from "./adjustments-client";

export default async function AdjustmentsPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "inventory:read") ||
    hasPermission(session.actor, "inventory.adjustment:create") ||
    hasPermission(session.actor, "inventory.adjustment:approve");

  if (!canRead) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses penyesuaian stok." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <AdjustmentsClient
      warehouses={warehouses}
      canCreate={hasPermission(session.actor, "inventory.adjustment:create")}
    />
  );
}
