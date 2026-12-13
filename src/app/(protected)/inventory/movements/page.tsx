import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { prisma } from "@/server/db/prisma";
import { hasPermission } from "@/server/security/rbac";
import { InventoryMovementsClient } from "./inventory-movements-client";

export default async function InventoryMovementsPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "inventory:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses data inventaris." />
    );
  }

  const assignedWarehouseIds = Array.from(session.actor.warehouseIds);
  const warehouses =
    assignedWarehouseIds.length > 0
      ? await prisma.warehouse.findMany({
          where: { id: { in: assignedWarehouseIds } },
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true },
        })
      : [];

  return <InventoryMovementsClient warehouses={warehouses} />;
}
