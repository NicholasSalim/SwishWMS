import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { hasPermission } from "@/server/security/rbac";
import { InventoryMovementsClient } from "./inventory-movements-client";

export default async function InventoryMovementsPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "inventory:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses data inventaris.
      </Alert>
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
