import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getPurchaseOrderById } from "@/server/modules/inbound/po.service";
import { hasPermission } from "@/server/security/rbac";
import { PoDetailClient } from "./po-detail-client";

export default async function PurchaseOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "po:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk melihat Purchase Order ini.
      </Alert>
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
