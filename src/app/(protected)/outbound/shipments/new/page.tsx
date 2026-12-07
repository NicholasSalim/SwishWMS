import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { NewShipmentClient } from "./new-shipment-client";

export default async function NewShipmentPage({
  searchParams,
}: {
  searchParams: Promise<{ deliveryOrderId?: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "dispatch:post")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk membuat pengiriman.
      </Alert>
    );
  }

  const sp = await searchParams;
  const assignedIds = Array.from(session.actor.warehouseIds);

  const [deliveryOrders, dispatchLocations] =
    assignedIds.length > 0
      ? await Promise.all([
          prisma.deliveryOrder.findMany({
            where: {
              warehouseId: { in: assignedIds },
              status: "PACKED",
              shipment: null,
            },
            orderBy: { createdAt: "desc" },
            include: {
              warehouse: { select: { id: true, code: true, name: true } },
              salesOrder: {
                select: {
                  code: true,
                  customer: { select: { name: true } },
                },
              },
              _count: { select: { packages: true } },
            },
          }),
          prisma.location.findMany({
            where: {
              warehouseId: { in: assignedIds },
              type: "DISPATCH",
              isActive: true,
            },
            orderBy: { code: "asc" },
            select: { id: true, warehouseId: true, code: true, name: true },
          }),
        ])
      : [[], []];

  return (
    <NewShipmentClient
      deliveryOrders={deliveryOrders.map((d) => ({
        id: d.id,
        code: d.code,
        warehouse: d.warehouse,
        customerName: d.salesOrder.customer.name,
        soCode: d.salesOrder.code,
        packageCount: d._count.packages,
      }))}
      dispatchLocations={dispatchLocations}
      defaultDeliveryOrderId={sp.deliveryOrderId}
    />
  );
}
