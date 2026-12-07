import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getReturnById } from "@/server/modules/inventory-control/return.service";
import { hasPermission } from "@/server/security/rbac";
import { ReturnDetailClient } from "./return-detail-client";

export default async function ReturnDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let returnOrder;
  try {
    returnOrder = await getReturnById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Retur barang tidak ditemukan."}
      </Alert>
    );
  }

  const locations = await prisma.location.findMany({
    where: { warehouseId: returnOrder.warehouse.id, isActive: true },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, type: true },
  });

  return (
    <ReturnDetailClient
      returnOrder={{
        id: returnOrder.id,
        code: returnOrder.code,
        type: returnOrder.type,
        status: returnOrder.status,
        reason: returnOrder.reason,
        notes: returnOrder.notes,
        warehouse: returnOrder.warehouse,
        receivingLocation: returnOrder.receivingLocation,
        salesOrder: returnOrder.salesOrder,
        items: returnOrder.items,
      }}
      locations={locations}
      canManage={hasPermission(session.actor, "return:manage")}
    />
  );
}
