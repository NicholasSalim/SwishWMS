import { ServerAlert } from "@/components/ui/server-alert";
import { canAccessInventoryTab } from "@/lib/navigation-access";
import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";
import { ReturnsClient } from "./returns-client";

export default async function ReturnsPage() {
  const session = await requirePageSession();

  if (!canAccessInventoryTab(session.actor.permissions, "returns")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses retur barang." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <ReturnsClient
      warehouses={warehouses}
      canManage={
        hasPermission(session.actor, "return:manage") ||
        hasPermission(session.actor, "return:receive")
      }
    />
  );
}
