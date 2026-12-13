import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { NewProductClient } from "./new-product-client";

export default async function NewProductPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengelola master data produk.
      </Alert>
    );
  }

  return <NewProductClient />;
}
