import { ServerAlert } from "@/components/ui/server-alert";
import { canAccessInventoryTab } from "@/lib/navigation-access";
import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";
import { AdjustmentsClient } from "./adjustments-client";

export default async function AdjustmentsPage() {
  const session = await requirePageSession();

  if (!canAccessInventoryTab(session.actor.permissions, "adjustments")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses penyesuaian stok." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <AdjustmentsClient
      warehouses={warehouses}
      canCreate={hasPermission(session.actor, "inventory.adjustment:create")}
    />
  );
}
