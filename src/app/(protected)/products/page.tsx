import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { ProductsClient } from "./products-client";

export default async function ProductsPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  if (!hasPermission(session.actor, "master_data:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses katalog produk.
      </Alert>
    );
  }

  return (
    <ProductsClient
      canManage={hasPermission(session.actor, "master_data:manage")}
    />
  );
}
