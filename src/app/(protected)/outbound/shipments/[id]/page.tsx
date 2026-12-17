import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { parseRouteId } from "@/server/http/route";
import { getShipmentById } from "@/server/modules/outbound/shipment.service";
import { hasPermission } from "@/server/security/rbac";
import { ShipmentDetailClient } from "./shipment-detail-client";

export default async function ShipmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  const { id } = await params;
  let shipment;
  try {
    shipment = await getShipmentById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error ? err.message : "Pengiriman tidak ditemukan."
        }
      />
    );
  }

  return (
    <ShipmentDetailClient
      shipment={{
        ...shipment,
        dispatchedAt: shipment.dispatchedAt?.toISOString() ?? null,
        createdAt: shipment.createdAt.toISOString(),
        deliveryOrder: {
          ...shipment.deliveryOrder,
          packages: shipment.deliveryOrder.packages.map((p) => ({
            ...p,
            verifiedAt: p.verifiedAt?.toISOString() ?? null,
          })),
        },
        pod: shipment.pod
          ? {
              id: shipment.pod.id,
              status: shipment.pod.status,
              recipientName: shipment.pod.recipientName,
              recipientTitle: shipment.pod.recipientTitle,
              receivedAt: shipment.pod.receivedAt.toISOString(),
              notes: shipment.pod.notes,
              recordedBy: shipment.pod.recordedBy,
            }
          : null,
      }}
      canDispatch={hasPermission(session.actor, "dispatch:post")}
      canScan={hasPermission(session.actor, "barcode:scan")}
    />
  );
}
