import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { SoFormClient } from "../so-form-client";

export default async function NewSalesOrderPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "so:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk membuat Sales Order.
      </Alert>
    );
  }

  const assignedIds = Array.from(session.actor.warehouseIds);
  const [warehouses, customers, products, stockGroups] = await Promise.all([
    assignedIds.length > 0
      ? prisma.warehouse.findMany({
          where: { id: { in: assignedIds }, isActive: true },
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve([]),
    prisma.customer.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      orderBy: { sku: "asc" },
      select: {
        id: true,
        sku: true,
        name: true,
        baseUom: true,
        uomConversions: { select: { uomCode: true, conversionFactor: true } },
      },
    }),
    assignedIds.length > 0
      ? prisma.inventoryBalance.groupBy({
          by: ["warehouseId", "productId"],
          where: {
            warehouseId: { in: assignedIds },
            status: "AVAILABLE",
            qtyOnHand: { gt: 0 },
            location: { isActive: true, type: "STORAGE" },
          },
          _sum: { qtyOnHand: true, qtyReserved: true },
        })
      : Promise.resolve([]),
  ]);

  const availableStockByWarehouse: Record<string, Record<string, number>> = {};
  for (const row of stockGroups) {
    const onHand = Number(row._sum.qtyOnHand ?? 0);
    const reserved = Number(row._sum.qtyReserved ?? 0);
    const avail = Number(Math.max(0, onHand - reserved).toFixed(6));
    if (avail > 0) {
      if (!availableStockByWarehouse[row.warehouseId]) {
        availableStockByWarehouse[row.warehouseId] = {};
      }
      availableStockByWarehouse[row.warehouseId]![row.productId] = avail;
    }
  }

  return (
    <SoFormClient
      mode="create"
      warehouses={warehouses}
      customers={customers}
      availableStockByWarehouse={availableStockByWarehouse}
      products={products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        baseUom: p.baseUom,
        uoms: Array.from(
          new Set([p.baseUom, ...p.uomConversions.map((c) => c.uomCode)]),
        ),
        uomFactors: Object.fromEntries([
          [p.baseUom, 1],
          ...p.uomConversions.map((c) => [
            c.uomCode,
            Number(c.conversionFactor),
          ]),
        ]),
      }))}
    />
  );
}
