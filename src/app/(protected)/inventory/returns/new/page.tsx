import { ServerAlert } from "@/components/ui/server-alert";
import { prisma } from "@/server/db/prisma";
import { requirePageSession } from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";
import { NewReturnClient } from "./new-return-client";

export default async function NewReturnPage() {
  const session = await requirePageSession();

  const canCreateCustomer =
    hasPermission(session.actor, "return:receive") ||
    hasPermission(session.actor, "return:manage");
  const canCreateSupplier = hasPermission(session.actor, "return:manage");

  if (!canCreateCustomer) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mencatat retur barang." />
    );
  }

  const assignedIds = Array.from(session.actor.warehouseIds);
  const [warehouses, locations, products, salesOrders, suppliers] =
    await Promise.all([
      assignedIds.length > 0
        ? prisma.warehouse.findMany({
            where: { id: { in: assignedIds }, isActive: true },
            orderBy: { code: "asc" },
            select: { id: true, code: true, name: true },
          })
        : Promise.resolve([]),
      assignedIds.length > 0
        ? prisma.location.findMany({
            where: { warehouseId: { in: assignedIds }, isActive: true },
            orderBy: { code: "asc" },
            select: { id: true, warehouseId: true, code: true, name: true, type: true },
          })
        : Promise.resolve([]),
      prisma.product.findMany({
        where: { isActive: true },
        orderBy: { sku: "asc" },
        select: { id: true, sku: true, name: true, baseUom: true },
      }),
      assignedIds.length > 0
        ? prisma.salesOrder.findMany({
            where: {
              warehouseId: { in: assignedIds },
              status: { in: ["PARTIALLY_FULFILLED", "FULFILLED"] },
            },
            orderBy: { createdAt: "desc" },
            take: 50,
            select: {
              id: true,
              code: true,
              warehouseId: true,
              customer: { select: { id: true, name: true } },
            },
          })
        : Promise.resolve([]),
      canCreateSupplier
        ? prisma.supplier.findMany({
            where: { isActive: true },
            orderBy: { name: "asc" },
            select: { id: true, code: true, name: true },
          })
        : Promise.resolve([]),
    ]);

  return (
    <NewReturnClient
      warehouses={warehouses}
      locations={locations}
      products={products}
      salesOrders={salesOrders}
      suppliers={suppliers}
      canCreateSupplierReturn={canCreateSupplier}
    />
  );
}
