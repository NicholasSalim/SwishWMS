import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getShipmentById } from "@/server/modules/outbound/shipment.service";
import { hasPermission } from "@/server/security/rbac";
import { ShipmentDetailClient } from "./shipment-detail-client";

export default async function ShipmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let shipment;
  try {
    shipment = await getShipmentById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Pengiriman tidak ditemukan."}
      </Alert>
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
