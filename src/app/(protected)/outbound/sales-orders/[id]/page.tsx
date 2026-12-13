import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { Alert } from "@/components/ui/alert";
import { parseRouteId } from "@/server/http/route";
import { getSalesOrderById } from "@/server/modules/outbound/so.service";
import { hasPermission } from "@/server/security/rbac";
import { SoDetailClient } from "./so-detail-client";

export default async function SalesOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "so:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk melihat Sales Order ini." />
    );
  }

  const { id } = await params;
  let so;
  try {
    so = await getSalesOrderById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Sales Order tidak ditemukan."}
      </Alert>
    );
  }

  return (
    <SoDetailClient
      so={{
        ...so,
        expectedDate: so.expectedDate?.toISOString() ?? null,
        approvedAt: so.approvedAt?.toISOString() ?? null,
        cancelledAt: so.cancelledAt?.toISOString() ?? null,
        createdAt: so.createdAt.toISOString(),
        reservations: so.reservations.map((r) => ({
          ...r,
          releasedAt: r.releasedAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        })),
      }}
      canApprove={hasPermission(session.actor, "so:approve")}
      canManage={hasPermission(session.actor, "so:manage")}
      canManageDo={hasPermission(session.actor, "do:manage")}
      canReserve={
        hasPermission(session.actor, "so:manage") ||
        hasPermission(session.actor, "so:approve") ||
        hasPermission(session.actor, "do:manage")
      }
    />
  );
}
