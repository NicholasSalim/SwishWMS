import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { ProductsClient } from "./products-client";

export default async function ProductsPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses katalog produk." />
    );
  }

  return (
    <ProductsClient
      canManage={hasPermission(session.actor, "master_data:manage")}
    />
  );
}
