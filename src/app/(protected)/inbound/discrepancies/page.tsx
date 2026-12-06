import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { DiscrepanciesClient } from "./discrepancies-client";

export default async function DiscrepanciesPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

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

  const assignedIds = Array.from(session.actor.warehouseIds);
  const warehouses =
    assignedIds.length > 0
      ? await prisma.warehouse.findMany({
          where: { id: { in: assignedIds } },
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true },
        })
      : [];

  return (
    <DiscrepanciesClient
      warehouses={warehouses}
      currentUserId={session.actor.userId}
      canApprove={hasPermission(session.actor, "discrepancy:approve")}
    />
  );
}
