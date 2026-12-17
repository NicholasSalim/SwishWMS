import { ServerAlert } from "@/components/ui/server-alert";
import { prisma } from "@/server/db/prisma";
import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";
import { NewStockCountClient } from "./new-stock-count-client";

export default async function NewStockCountPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "stock_count:execute")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk membuat sesi stock opname." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor, {
    activeOnly: true,
  });
  const whIds = warehouses.map((w) => w.id);
  const [locations, products] = await Promise.all([
    whIds.length > 0
      ? prisma.location.findMany({
          where: { warehouseId: { in: whIds }, isActive: true },
          orderBy: { code: "asc" },
          select: { id: true, warehouseId: true, code: true, name: true },
        })
      : Promise.resolve([]),
    prisma.product.findMany({
      where: { isActive: true },
      orderBy: { sku: "asc" },
      select: { id: true, sku: true, name: true },
    }),
  ]);

  return (
    <NewStockCountClient
      warehouses={warehouses}
      locations={locations}
      products={products}
    />
  );
}
