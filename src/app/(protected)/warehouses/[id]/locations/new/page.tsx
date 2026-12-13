import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { NewLocationClient } from "./new-location-client";

export default async function NewLocationPage({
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
  return <NewLocationClient warehouseId={id} />;
}
