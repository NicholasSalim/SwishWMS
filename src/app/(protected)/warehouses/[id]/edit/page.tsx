import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { EditWarehouseClient } from "./edit-warehouse-client";

export default async function EditWarehousePage({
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

  if (!hasPermission(session.actor, "warehouse:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengelola gudang.
      </Alert>
    );
  }

  const { id } = await params;
  return <EditWarehouseClient warehouseId={id} />;
}
