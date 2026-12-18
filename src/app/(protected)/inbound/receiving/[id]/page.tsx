import { prisma } from "@/server/db/prisma";
import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { parseRouteId } from "@/server/http/route";
import { getReceivingById } from "@/server/modules/inbound/receiving.service";
import { hasPermission } from "@/server/security/rbac";
import { ReceivingDetailClient } from "./receiving-detail-client";

export default async function ReceivingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  const { id } = await params;
  let receiving;
  try {
    receiving = await getReceivingById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error
            ? err.message
            : "Sesi penerimaan barang tidak ditemukan."
        }
      />
    );
  }

  const allProducts =
    receiving.status === "IN_PROGRESS" &&
    hasPermission(session.actor, "discrepancy:create")
      ? await prisma.product.findMany({
          where: { isActive: true },
          orderBy: { sku: "asc" },
          select: { id: true, sku: true, name: true },
        })
      : [];

  return (
    <ReceivingDetailClient
      receiving={{
        ...receiving,
        confirmedAt: receiving.confirmedAt?.toISOString() ?? null,
        createdAt: receiving.createdAt.toISOString(),
        grn: receiving.grn
          ? {
              ...receiving.grn,
              confirmedAt: receiving.grn.confirmedAt.toISOString(),
            }
          : null,
        discrepancies: receiving.discrepancies.map((d) => ({
          ...d,
          resolvedAt: d.resolvedAt?.toISOString() ?? null,
          createdAt: d.createdAt.toISOString(),
        })),
      }}
      canExecute={hasPermission(session.actor, "receiving:execute")}
      canScan={hasPermission(session.actor, "barcode:scan")}
      canConfirmGrn={hasPermission(session.actor, "grn:confirm")}
      canReverseGrn={hasPermission(session.actor, "grn:reverse")}
      canCreateDiscrepancy={hasPermission(session.actor, "discrepancy:create")}
      canManageDelivery={hasPermission(session.actor, "inbound_delivery:manage")}
      catalogProducts={allProducts}
    />
  );
}
