import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { PurchaseOrdersClient } from "./purchase-orders-client";

export default async function PurchaseOrdersPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "po:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses Purchase Order.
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
    <PurchaseOrdersClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "po:manage")}
    />
  );
}
