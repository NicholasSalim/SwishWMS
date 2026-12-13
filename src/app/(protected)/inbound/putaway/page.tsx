import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { PutawayListClient } from "./putaway-list-client";

export default async function PutawayListPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "putaway:execute") ||
    hasPermission(session.actor, "inventory:read") ||
    hasPermission(session.actor, "po:read") ||
    hasPermission(session.actor, "receiving:execute");

  if (!canRead) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk melihat tugas putaway." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return <PutawayListClient warehouses={warehouses} />;
}
