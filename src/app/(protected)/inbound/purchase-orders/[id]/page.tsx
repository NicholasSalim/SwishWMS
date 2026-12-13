import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { Alert } from "@/components/ui/alert";
import { parseRouteId } from "@/server/http/route";
import { getPurchaseOrderById } from "@/server/modules/inbound/po.service";
import { hasPermission } from "@/server/security/rbac";
import { PoDetailClient } from "./po-detail-client";

export default async function PurchaseOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "po:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk melihat Purchase Order ini." />
    );
  }

  const { id } = await params;
  let po;
  try {
    po = await getPurchaseOrderById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Purchase Order tidak ditemukan."}
      </Alert>
    );
  }

  return (
    <PoDetailClient
      po={{
        ...po,
        expectedDate: po.expectedDate?.toISOString() ?? null,
        approvedAt: po.approvedAt?.toISOString() ?? null,
        cancelledAt: po.cancelledAt?.toISOString() ?? null,
        createdAt: po.createdAt.toISOString(),
        deliveries: po.deliveries.map((d) => ({
          ...d,
          arrivedAt: d.arrivedAt?.toISOString() ?? null,
          createdAt: d.createdAt.toISOString(),
        })),
      }}
      canApprove={hasPermission(session.actor, "po:approve")}
      canManage={hasPermission(session.actor, "po:manage")}
      canManageDeliveries={hasPermission(
        session.actor,
        "inbound_delivery:manage",
      )}
    />
  );
}
