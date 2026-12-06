import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getReceivingById } from "@/server/modules/inbound/receiving.service";
import { hasPermission } from "@/server/security/rbac";
import { ReceivingDetailClient } from "./receiving-detail-client";

export default async function ReceivingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let receiving;
  try {
    receiving = await getReceivingById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error
          ? err.message
          : "Sesi penerimaan barang tidak ditemukan."}
      </Alert>
    );
  }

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
      canConfirmGrn={hasPermission(session.actor, "grn:confirm")}
      canCreateDiscrepancy={hasPermission(session.actor, "discrepancy:create")}
    />
  );
}
