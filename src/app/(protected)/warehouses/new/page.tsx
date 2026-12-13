import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { NewWarehouseClient } from "./new-warehouse-client";

export default async function NewWarehousePage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "warehouse:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengelola gudang.
      </Alert>
    );
  }

  return <NewWarehouseClient />;
}
