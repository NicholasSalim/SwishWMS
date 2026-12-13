import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { CategoriesClient } from "./categories-client";

export default async function ProductCategoriesPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses kategori produk." />
    );
  }

  return (
    <CategoriesClient
      canManage={hasPermission(session.actor, "master_data:manage")}
    />
  );
}
