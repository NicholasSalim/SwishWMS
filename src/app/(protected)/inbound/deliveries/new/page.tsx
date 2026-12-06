import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { NewDeliveryClient } from "./new-delivery-client";

export default async function NewInboundDeliveryPage({
  searchParams,
}: {
  searchParams: Promise<{ poId?: string | string[] }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "inbound_delivery:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mendaftarkan kedatangan barang masuk.
      </Alert>
    );
  }

  const params = await searchParams;
  const preselectedPoId = Array.isArray(params.poId)
    ? params.poId[0]
    : params.poId;

  const assignedIds = Array.from(session.actor.warehouseIds);
  const eligiblePos =
    assignedIds.length > 0
      ? await prisma.purchaseOrder.findMany({
          where: {
            warehouseId: { in: assignedIds },
            status: { in: ["APPROVED", "PARTIALLY_RECEIVED"] },
            deliveries: {
              none: {
                status: { in: ["SCHEDULED", "ARRIVED", "RECEIVING"] },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            code: true,
            warehouse: { select: { code: true } },
            supplier: { select: { name: true } },
          },
        })
      : [];

  return (
    <NewDeliveryClient
      eligiblePos={eligiblePos.map((p) => ({
        id: p.id,
        code: p.code,
        warehouseCode: p.warehouse.code,
        supplierName: p.supplier.name,
      }))}
      preselectedPoId={preselectedPoId}
    />
  );
}
