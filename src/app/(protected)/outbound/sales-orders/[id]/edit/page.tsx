import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getSalesOrderById } from "@/server/modules/outbound/so.service";
import { hasPermission } from "@/server/security/rbac";
import { SoFormClient } from "../../so-form-client";

export default async function EditSalesOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "so:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengubah Sales Order.
      </Alert>
    );
  }

  const { id } = await params;
  let so;
  try {
    so = await getSalesOrderById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Sales Order tidak ditemukan."}
      </Alert>
    );
  }

  if (so.status !== "DRAFT") {
    return (
      <Alert variant="error">
        Hanya Sales Order berstatus DRAFT yang dapat diubah.
      </Alert>
    );
  }

  const assignedIds = Array.from(session.actor.warehouseIds);
  const [warehouses, customers, products] = await Promise.all([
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
        uomConversions: { select: { uomCode: true } },
      },
    }),
  ]);

  return (
    <SoFormClient
      mode="edit"
      warehouses={warehouses}
      customers={customers}
      products={products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        baseUom: p.baseUom,
        uoms: Array.from(
          new Set([p.baseUom, ...p.uomConversions.map((c) => c.uomCode)]),
        ),
      }))}
      initial={{
        id: so.id,
        code: so.code,
        warehouseId: so.warehouse.id,
        customerId: so.customer.id,
        expectedDate: so.expectedDate
          ? so.expectedDate.toISOString().slice(0, 10)
          : "",
        customerPoRef: so.customerPoRef ?? "",
        notes: so.notes ?? "",
        items: so.items.map((it) => ({
          productId: it.product.id,
          uomCode: it.uomCode,
          orderedQty: it.orderedQty,
          unitPrice: it.unitPrice,
        })),
      }}
    />
  );
}
