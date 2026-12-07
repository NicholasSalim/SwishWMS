import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getTransferById } from "@/server/modules/inventory-control/transfer.service";
import { hasPermission } from "@/server/security/rbac";
import { TransferDetailClient } from "./transfer-detail-client";

export default async function TransferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let transfer;
  try {
    transfer = await getTransferById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Transfer stok tidak ditemukan."}
      </Alert>
    );
  }

  return (
    <TransferDetailClient
      transfer={{
        id: transfer.id,
        code: transfer.code,
        status: transfer.status,
        notes: transfer.notes,
        fromWarehouse: transfer.fromWarehouse,
        items: transfer.items,
      }}
      canExecute={hasPermission(session.actor, "transfer:execute")}
    />
  );
}
