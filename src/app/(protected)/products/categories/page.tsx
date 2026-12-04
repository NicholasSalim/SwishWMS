import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { CategoriesClient } from "./categories-client";

export default async function ProductCategoriesPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "master_data:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses kategori produk.
      </Alert>
    );
  }

  return (
    <CategoriesClient
      canManage={hasPermission(session.actor, "master_data:manage")}
    />
  );
}
