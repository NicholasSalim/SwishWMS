import { ServerAlert } from "@/components/ui/server-alert";
import { prisma } from "@/server/db/prisma";
import { requirePageSession } from "@/server/http/page";
import { parseRouteId } from "@/server/http/route";
import { getPurchaseOrderById } from "@/server/modules/inbound/po.service";
import { hasPermission } from "@/server/security/rbac";
import { NewPoClient } from "../../new/new-po-client";

export default async function EditPurchaseOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "po:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengubah Purchase Order." />
    );
  }

  const { id } = await params;
  let po;
  try {
    po = await getPurchaseOrderById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error ? err.message : "Purchase Order tidak ditemukan."
        }
      />
    );
  }

  if (po.status !== "DRAFT") {
    return (
      <ServerAlert message="Hanya Purchase Order berstatus DRAFT yang dapat diubah." />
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
      initialPo={{
        id: po.id,
        code: po.code,
        warehouseId: po.warehouse.id,
        supplierId: po.supplier.id,
        expectedDate: po.expectedDate?.toISOString() ?? null,
        notes: po.notes,
        items: po.items.map((item) => ({
          productId: item.product.id,
          uomCode: item.uomCode,
          orderedQty: item.orderedQty,
          unitPrice: item.unitPrice,
        })),
      }}
    />
  );
}

