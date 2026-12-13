import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { ReceivingListClient } from "./receiving-list-client";

export default async function ReceivingListPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "receiving:execute") ||
    hasPermission(session.actor, "grn:confirm") ||
    hasPermission(session.actor, "po:read") ||
    hasPermission(session.actor, "discrepancy:investigate") ||
    hasPermission(session.actor, "discrepancy:approve");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk melihat data penerimaan barang.
      </Alert>
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <ReceivingListClient
      warehouses={warehouses}
      canExecute={hasPermission(session.actor, "receiving:execute")}
    />
  );
}
