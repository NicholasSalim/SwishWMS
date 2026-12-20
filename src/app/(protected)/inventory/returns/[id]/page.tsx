import { ServerAlert } from "@/components/ui/server-alert";
import { prisma } from "@/server/db/prisma";
import { requirePageSession } from "@/server/http/page";
import { parseRouteId } from "@/server/http/route";
import { getReturnById } from "@/server/modules/inventory-control/return.service";
import { hasPermission } from "@/server/security/rbac";
import { ReturnDetailClient } from "./return-detail-client";

export default async function ReturnDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  const { id } = await params;
  let returnOrder;
  try {
    returnOrder = await getReturnById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error ? err.message : "Retur barang tidak ditemukan."
        }
      />
    );
  }

  const locations = await prisma.location.findMany({
    where: { warehouseId: returnOrder.warehouse.id, isActive: true },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, type: true },
  });

  const canManage = hasPermission(session.actor, "return:manage");
  const canApprove = hasPermission(session.actor, "return:approve");
  const requiresManagerApproval =
    returnOrder.type === "SUPPLIER_RETURN" ||
    returnOrder.items.some(
      (i) => i.disposition === "DISPOSAL" || i.disposition === "SUPPLIER_RETURN",
    );
  const passesSoD =
    session.actor.userId !== returnOrder.createdById &&
    session.actor.userId !== returnOrder.inspectedById;
  const canComplete = requiresManagerApproval
    ? canApprove && passesSoD
    : canManage || canApprove;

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
      canManage={canManage}
      canComplete={canComplete}
      canCancel={canManage || (canApprove && requiresManagerApproval)}
      requiresManagerApproval={
        requiresManagerApproval && !canComplete && canManage
      }
    />
  );
}
