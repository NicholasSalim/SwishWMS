import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { canAccessInboundTab } from "@/lib/navigation-access";
import { hasPermission } from "@/server/security/rbac";
import { ReceivingListClient } from "./receiving-list-client";

export default async function ReceivingListPage() {
  const session = await requirePageSession();

  const canRead = canAccessInboundTab(session.actor.permissions, "receiving");

  if (!canRead) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk melihat data penerimaan barang." />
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
