import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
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
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses penyesuaian stok.
      </Alert>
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
