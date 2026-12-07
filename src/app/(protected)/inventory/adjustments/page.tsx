import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { AdjustmentsClient } from "./adjustments-client";

export default async function AdjustmentsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const canRead =
    hasPermission(session.actor, "inventory:read") ||
    hasPermission(session.actor, "inventory.adjustment:create") ||
    hasPermission(session.actor, "inventory.adjustment:approve");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses penyesuaian stok.
      </Alert>
    );
  }

  const assignedIds = Array.from(session.actor.warehouseIds);
  const warehouses =
    assignedIds.length > 0
      ? await prisma.warehouse.findMany({
          where: { id: { in: assignedIds } },
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true },
        })
      : [];

  return (
    <AdjustmentsClient
      warehouses={warehouses}
      canCreate={hasPermission(session.actor, "inventory.adjustment:create")}
    />
  );
}
