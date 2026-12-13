import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { LocationsClient } from "./locations-client";

export default async function WarehouseLocationsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "warehouse:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses data gudang.
      </Alert>
    );
  }

  const { id } = await params;
  return (
    <LocationsClient
      warehouseId={id}
      canManage={hasPermission(session.actor, "warehouse:manage")}
      canPrint={
        hasPermission(session.actor, "document:print") ||
        hasPermission(session.actor, "warehouse:manage")
      }
    />
  );
}
