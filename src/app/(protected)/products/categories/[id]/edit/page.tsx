import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { EditCategoryClient } from "./edit-category-client";

export default async function EditCategoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola kategori produk." />
    );
  }

  const { id } = await params;
  return <EditCategoryClient categoryId={id} />;
}
