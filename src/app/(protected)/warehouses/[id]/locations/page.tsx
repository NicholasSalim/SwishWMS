import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { LocationsClient } from "./locations-client";

export default async function WarehouseLocationsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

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
