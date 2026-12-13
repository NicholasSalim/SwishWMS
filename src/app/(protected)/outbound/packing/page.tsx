import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { PackingQueueClient } from "./packing-queue-client";

export default async function PackingQueuePage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "checking:verify") ||
    hasPermission(session.actor, "packing:execute") ||
    hasPermission(session.actor, "so:read") ||
    hasPermission(session.actor, "do:manage") ||
    hasPermission(session.actor, "dispatch:post");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses antrean Cek & Kemas.
      </Alert>
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return <PackingQueueClient warehouses={warehouses} />;
}
