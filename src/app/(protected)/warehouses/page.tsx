import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { WarehousesClient } from "./warehouses-client";

export default async function WarehousesPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "warehouse:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses data gudang." />
    );
  }

  return (
    <WarehousesClient
      canManage={hasPermission(session.actor, "warehouse:manage")}
    />
  );
}
