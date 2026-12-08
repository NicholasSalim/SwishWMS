import { redirect } from "next/navigation";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";

export interface ReportWarehouseOption {
  id: string;
  code: string;
  name: string;
}

export async function getReportPageContext(): Promise<{
  allowed: boolean;
  warehouses: ReportWarehouseOption[];
}> {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  if (!hasPermission(session.actor, "report:read")) {
    return { allowed: false, warehouses: [] };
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

  return { allowed: true, warehouses };
}
