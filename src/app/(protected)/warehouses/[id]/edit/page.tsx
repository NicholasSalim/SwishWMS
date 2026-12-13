import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { EditWarehouseClient } from "./edit-warehouse-client";

export default async function EditWarehousePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "warehouse:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola gudang." />
    );
  }

  const { id } = await params;
  return <EditWarehouseClient warehouseId={id} />;
}
