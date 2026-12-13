import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { WarehousesClient } from "./warehouses-client";

export default async function WarehousesPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "warehouse:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses data gudang.
      </Alert>
    );
  }

  return (
    <WarehousesClient
      canManage={hasPermission(session.actor, "warehouse:manage")}
    />
  );
}
