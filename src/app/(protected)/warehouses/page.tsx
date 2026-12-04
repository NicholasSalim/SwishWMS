import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { WarehousesClient } from "./warehouses-client";

export default async function WarehousesPage() {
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

  return (
    <WarehousesClient
      canManage={hasPermission(session.actor, "warehouse:manage")}
    />
  );
}
