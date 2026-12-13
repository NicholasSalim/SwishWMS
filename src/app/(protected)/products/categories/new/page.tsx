import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { NewCategoryClient } from "./new-category-client";

export default async function NewCategoryPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengelola kategori produk.
      </Alert>
    );
  }

  return <NewCategoryClient />;
}
