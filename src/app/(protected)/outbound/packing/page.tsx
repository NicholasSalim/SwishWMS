import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { PackingQueueClient } from "./packing-queue-client";

export default async function PackingQueuePage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const canRead =
    hasPermission(session.actor, "checking:verify") ||
    hasPermission(session.actor, "packing:execute") ||
    hasPermission(session.actor, "so:read") ||
    hasPermission(session.actor, "do:manage") ||
    hasPermission(session.actor, "dispatch:post");

  if (!canRead) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses antrean Cek & Kemas.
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

  return <PackingQueueClient warehouses={warehouses} />;
}
