import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { NewAdjustmentClient } from "./new-adjustment-client";

export default async function NewAdjustmentPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "inventory.adjustment:create")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengajukan penyesuaian stok.
      </Alert>
    );
  }

  const assignedIds = Array.from(session.actor.warehouseIds);
  const [warehouses, locations, products] = await Promise.all([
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
  ]);

  return (
    <NewAdjustmentClient
      warehouses={warehouses}
      locations={locations}
      products={products}
    />
  );
}
