import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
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
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses tugas picking." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return <PickingListClient warehouses={warehouses} />;
}
