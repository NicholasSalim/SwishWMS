import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getDeliveryOrderById } from "@/server/modules/outbound/delivery-order.service";
import { hasPermission } from "@/server/security/rbac";
import { DoDetailClient } from "./do-detail-client";

export default async function DeliveryOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let deliveryOrder;
  try {
    deliveryOrder = await getDeliveryOrderById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Delivery Order tidak ditemukan."}
      </Alert>
    );
  }

  return (
    <DoDetailClient
      deliveryOrder={{
        id: deliveryOrder.id,
        code: deliveryOrder.code,
        status: deliveryOrder.status,
        notes: deliveryOrder.notes,
        warehouse: deliveryOrder.warehouse,
        stagingLocation: deliveryOrder.stagingLocation,
        salesOrder: deliveryOrder.salesOrder,
        createdAt: deliveryOrder.createdAt.toISOString(),
        items: deliveryOrder.items,
        shipment: deliveryOrder.shipment
          ? {
              ...deliveryOrder.shipment,
              dispatchedAt:
                deliveryOrder.shipment.dispatchedAt?.toISOString() ?? null,
            }
          : null,
        pickingTasks: deliveryOrder.pickingTasks.map((t) => ({
          ...t,
          pickedAt: t.pickedAt?.toISOString() ?? null,
        })),
        packages: deliveryOrder.packages.map((p) => ({
          ...p,
          verifiedAt: p.verifiedAt?.toISOString() ?? null,
          createdAt: p.createdAt.toISOString(),
        })),
      }}
      canManageDo={hasPermission(session.actor, "do:manage")}
      canCheck={hasPermission(session.actor, "checking:verify")}
      canPack={hasPermission(session.actor, "packing:execute")}
      canDispatch={hasPermission(session.actor, "dispatch:post")}
    />
  );
}
