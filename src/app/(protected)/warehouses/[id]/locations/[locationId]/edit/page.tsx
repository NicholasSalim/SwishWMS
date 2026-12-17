import { ServerAlert } from "@/components/ui/server-alert";
import { canManageLocations } from "@/lib/navigation-access";
import { requirePageSession } from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";
import { EditLocationClient } from "./edit-location-client";

export default async function EditLocationPage({
  params,
}: {
  params: Promise<{ id: string; locationId: string }>;
}) {
  const session = await requirePageSession();
  const { id, locationId } = await params;

  if (
    !canManageLocations(session.actor.permissions) ||
    (!hasPermission(session.actor, "warehouse:manage") &&
      !session.actor.warehouseIds.has(id))
  ) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola lokasi gudang." />
    );
  }

  return <EditLocationClient warehouseId={id} locationId={locationId} />;
}
