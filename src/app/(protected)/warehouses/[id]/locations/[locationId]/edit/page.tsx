import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { EditLocationClient } from "./edit-location-client";

export default async function EditLocationPage({
  params,
}: {
  params: Promise<{ id: string; locationId: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "warehouse:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola gudang." />
    );
  }

  const { id, locationId } = await params;
  return <EditLocationClient warehouseId={id} locationId={locationId} />;
}
