import { canAccessInboundTab } from "@/lib/navigation-access";
import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { DiscrepanciesClient } from "./discrepancies-client";

export default async function DiscrepanciesPage() {
  const session = await requirePageSession();

  if (!canAccessInboundTab(session.actor.permissions, "discrepancies")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk melihat laporan selisih penerimaan." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);

  return (
    <DiscrepanciesClient
      warehouses={warehouses}
      currentUserId={session.actor.userId}
      canApprove={hasPermission(session.actor, "discrepancy:approve")}
    />
  );
}
