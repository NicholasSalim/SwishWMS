import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { EditProductClient } from "./edit-product-client";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola master data produk." />
    );
  }

  const { id } = await params;
  return <EditProductClient productId={id} />;
}
