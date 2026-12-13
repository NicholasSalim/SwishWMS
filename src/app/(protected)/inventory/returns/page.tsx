import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { ReturnsClient } from "./returns-client";

export default async function ReturnsPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "inventory:read") ||
    hasPermission(session.actor, "return:manage");

  if (!canRead) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses retur barang." />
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
