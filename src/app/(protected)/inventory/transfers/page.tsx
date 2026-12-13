import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { TransfersClient } from "./transfers-client";

export default async function TransfersPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "inventory:read") ||
    hasPermission(session.actor, "transfer:execute");

  if (!canRead) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses transfer stok." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <TransfersClient
      warehouses={warehouses}
      canExecute={hasPermission(session.actor, "transfer:execute")}
    />
  );
}
