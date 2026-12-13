import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { CategoriesClient } from "./categories-client";

export default async function ProductCategoriesPage() {
  const session = await requirePageSession();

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
