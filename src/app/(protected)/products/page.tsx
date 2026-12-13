import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { ProductsClient } from "./products-client";

export default async function ProductsPage() {
  const session = await requirePageSession();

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
