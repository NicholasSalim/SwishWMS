import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { DeliveriesClient } from "./deliveries-client";

export default async function InboundDeliveriesPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const canRead =
    hasPermission(session.actor, "po:read") ||
    hasPermission(session.actor, "inbound_delivery:manage") ||
    hasPermission(session.actor, "receiving:execute");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk melihat kedatangan barang masuk.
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
    <DeliveriesClient
      warehouses={warehouses}
      canManage={hasPermission(session.actor, "inbound_delivery:manage")}
    />
  );
}
