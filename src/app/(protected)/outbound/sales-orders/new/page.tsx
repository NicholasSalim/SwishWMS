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
      mode="create"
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
    />
  );
}
