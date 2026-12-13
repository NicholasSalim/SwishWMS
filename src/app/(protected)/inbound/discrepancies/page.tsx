import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { DiscrepanciesClient } from "./discrepancies-client";

export default async function DiscrepanciesPage() {
  const session = await requirePageSession();

  const canRead =
    hasPermission(session.actor, "discrepancy:create") ||
    hasPermission(session.actor, "discrepancy:investigate") ||
    hasPermission(session.actor, "discrepancy:approve") ||
    hasPermission(session.actor, "receiving:execute");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk melihat laporan selisih penerimaan.
      </Alert>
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
