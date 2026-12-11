import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getDeliveryOrderById } from "@/server/modules/outbound/delivery-order.service";
import { hasPermission } from "@/server/security/rbac";
import { PackingStationClient } from "./packing-station-client";

export default async function PackingStationPage({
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
    <PackingStationClient
      deliveryOrder={{
        id: deliveryOrder.id,
        code: deliveryOrder.code,
        status: deliveryOrder.status,
        warehouse: deliveryOrder.warehouse,
        stagingLocation: deliveryOrder.stagingLocation,
        salesOrder: deliveryOrder.salesOrder,
        items: deliveryOrder.items,
        shipment: deliveryOrder.shipment
          ? {
              ...deliveryOrder.shipment,
              dispatchedAt:
                deliveryOrder.shipment.dispatchedAt?.toISOString() ?? null,
            }
          : null,
        packages: deliveryOrder.packages.map((p) => ({
          ...p,
          verifiedAt: p.verifiedAt?.toISOString() ?? null,
          createdAt: p.createdAt.toISOString(),
        })),
      }}
      canCheck={hasPermission(session.actor, "checking:verify")}
      canPack={hasPermission(session.actor, "packing:execute")}
      canDispatch={hasPermission(session.actor, "dispatch:post")}
    />
  );
}
