import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { prisma } from "@/server/db/prisma";
import { hasPermission } from "@/server/security/rbac";
import { NewPoClient } from "./new-po-client";

export default async function NewPurchaseOrderPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "po:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk membuat Purchase Order." />
    );
  }

  const assignedIds = Array.from(session.actor.warehouseIds);
  const [warehouses, suppliers, products] = await Promise.all([
    assignedIds.length > 0
      ? prisma.warehouse.findMany({
          where: { id: { in: assignedIds }, isActive: true },
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve([]),
    prisma.supplier.findMany({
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
        uomConversions: { select: { uomCode: true } },
      },
    }),
  ]);

  return (
    <NewPoClient
      warehouses={warehouses}
      suppliers={suppliers}
      products={products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        baseUom: p.baseUom,
        uoms: Array.from(
          new Set([p.baseUom, ...p.uomConversions.map((c) => c.uomCode)]),
        ),
      }))}
    />
  );
}
