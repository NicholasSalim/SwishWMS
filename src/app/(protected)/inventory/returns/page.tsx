import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { ReturnsClient } from "./returns-client";

export default async function ReturnsPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "inventory:read") ||
    hasPermission(session.actor, "return:manage");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses retur barang.
      </Alert>
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <ReturnsClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "return:manage")}
    />
  );
}
