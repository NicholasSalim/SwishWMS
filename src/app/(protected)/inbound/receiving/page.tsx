import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { ReceivingListClient } from "./receiving-list-client";

export default async function ReceivingListPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const canRead =
    hasPermission(session.actor, "receiving:execute") ||
    hasPermission(session.actor, "grn:confirm") ||
    hasPermission(session.actor, "po:read") ||
    hasPermission(session.actor, "discrepancy:investigate") ||
    hasPermission(session.actor, "discrepancy:approve");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk melihat data penerimaan barang.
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
    <ReceivingListClient
      warehouses={warehouses}
      canExecute={hasPermission(session.actor, "receiving:execute")}
    />
  );
}
