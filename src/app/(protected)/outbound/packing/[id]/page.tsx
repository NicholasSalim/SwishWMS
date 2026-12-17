import { ServerAlert } from "@/components/ui/server-alert";
import { canAccessOutboundTab } from "@/lib/navigation-access";
import { requirePageSession } from "@/server/http/page";
import { parseRouteId } from "@/server/http/route";
import { getDeliveryOrderById } from "@/server/modules/outbound/delivery-order.service";
import { hasPermission } from "@/server/security/rbac";
import { PackingStationClient } from "./packing-station-client";

export default async function PackingStationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!canAccessOutboundTab(session.actor.permissions, "packing")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses stasiun pengecekan & pengemasan." />
    );
  }

  const { id } = await params;
  let deliveryOrder;
  try {
    deliveryOrder = await getDeliveryOrderById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error
            ? err.message
            : "Delivery Order tidak ditemukan."
        }
      />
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
