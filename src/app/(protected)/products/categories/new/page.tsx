import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { NewCategoryClient } from "./new-category-client";

export default async function NewCategoryPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola kategori produk." />
    );
  }

  return <NewCategoryClient />;
}
