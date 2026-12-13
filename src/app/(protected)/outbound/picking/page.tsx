import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { PickingListClient } from "./picking-list-client";

export default async function PickingTasksPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "picking:execute") ||
    hasPermission(session.actor, "do:manage") ||
    hasPermission(session.actor, "so:read");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses tugas picking.
      </Alert>
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return <PickingListClient warehouses={warehouses} />;
}
