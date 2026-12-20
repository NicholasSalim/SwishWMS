import { ServerAlert } from "@/components/ui/server-alert";
import { canManageLocations } from "@/lib/navigation-access";
import { requirePageSession } from "@/server/http/page";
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
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses data gudang." />
    );
  }

  const { id } = await params;
  if (
    !hasPermission(session.actor, "warehouse:manage") &&
    !session.actor.warehouseIds.has(id)
  ) {
    return (
      <ServerAlert message="Anda tidak memiliki akses ke gudang ini." />
    );
  }
  const canManage = canManageLocations(session.actor.permissions);
  return (
    <LocationsClient
      warehouseId={id}
      canManage={canManage}
      canPrint={hasPermission(session.actor, "document:print") || canManage}
    />
  );
}
