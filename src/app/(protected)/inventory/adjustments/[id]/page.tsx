import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getAdjustmentById } from "@/server/modules/inventory-control/adjustment.service";
import { hasPermission } from "@/server/security/rbac";
import { AdjustmentDetailClient } from "./adjustment-detail-client";

export default async function AdjustmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let adjustment;
  try {
    adjustment = await getAdjustmentById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error
          ? err.message
          : "Penyesuaian stok tidak ditemukan."}
      </Alert>
    );
  }

  return (
    <AdjustmentDetailClient
      adjustment={{
        ...adjustment,
        approvedAt: adjustment.approvedAt?.toISOString() ?? null,
        rejectedAt: adjustment.rejectedAt?.toISOString() ?? null,
        postedAt: adjustment.postedAt?.toISOString() ?? null,
        createdAt: adjustment.createdAt.toISOString(),
      }}
      canCreate={hasPermission(session.actor, "inventory.adjustment:create")}
      canApprove={hasPermission(session.actor, "inventory.adjustment:approve")}
    />
  );
}
