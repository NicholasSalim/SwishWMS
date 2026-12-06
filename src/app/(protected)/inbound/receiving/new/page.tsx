import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { NewReceivingClient } from "./new-receiving-client";

export default async function NewReceivingPage({
  searchParams,
}: {
  searchParams: Promise<{ deliveryId?: string | string[] }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "receiving:execute")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk memulai sesi penerimaan barang.
      </Alert>
    );
  }

  const params = await searchParams;
  const preselectedDeliveryId = Array.isArray(params.deliveryId)
    ? params.deliveryId[0]
    : params.deliveryId;

  const assignedIds = Array.from(session.actor.warehouseIds);
  const [deliveries, locations] = await Promise.all([
    assignedIds.length > 0
      ? prisma.inboundDelivery.findMany({
          where: {
            warehouseId: { in: assignedIds },
            status: "ARRIVED",
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            code: true,
            warehouseId: true,
            warehouse: { select: { code: true } },
            purchaseOrder: {
              select: {
                code: true,
                supplier: { select: { name: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
    assignedIds.length > 0
      ? prisma.location.findMany({
          where: {
            warehouseId: { in: assignedIds },
            isActive: true,
            type: { in: ["RECEIVING", "QUARANTINE"] },
          },
          orderBy: { code: "asc" },
          select: {
            id: true,
            warehouseId: true,
            code: true,
            name: true,
            type: true,
          },
        })
      : Promise.resolve([]),
  ]);

  return (
    <NewReceivingClient
      deliveries={deliveries.map((d) => ({
        id: d.id,
        code: d.code,
        warehouseId: d.warehouseId,
        warehouseCode: d.warehouse.code,
        poCode: d.purchaseOrder.code,
        supplierName: d.purchaseOrder.supplier.name,
      }))}
      locations={locations}
      preselectedDeliveryId={preselectedDeliveryId}
    />
  );
}
