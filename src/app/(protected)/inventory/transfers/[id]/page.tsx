import { ServerAlert } from "@/components/ui/server-alert";
import { requirePageSession } from "@/server/http/page";
import { parseRouteId } from "@/server/http/route";
import { getTransferById } from "@/server/modules/inventory-control/transfer.service";
import { hasPermission } from "@/server/security/rbac";
import { TransferDetailClient } from "./transfer-detail-client";

export default async function TransferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  const { id } = await params;
  let transfer;
  try {
    transfer = await getTransferById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error ? err.message : "Transfer stok tidak ditemukan."
        }
      />
    );
  }

  const hasStatusChange = transfer.items.some(
    (i) => i.fromStatus !== i.toStatus,
  );
  const canExecute = hasPermission(session.actor, "transfer:execute");
  const canApproveStatusChange =
    hasPermission(session.actor, "discrepancy:approve") ||
    hasPermission(session.actor, "inventory.adjustment:approve");
  const canConfirm = hasStatusChange ? canApproveStatusChange : canExecute;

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
      canConfirm={canConfirm}
      canCancel={canExecute || (hasStatusChange && canApproveStatusChange)}
      requiresManagerApproval={hasStatusChange && !canConfirm && canExecute}
    />
  );
}
