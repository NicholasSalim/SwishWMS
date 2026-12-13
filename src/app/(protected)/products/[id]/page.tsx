import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { ProductDetailClient } from "./product-detail-client";

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses katalog produk.
      </Alert>
    );
  }

  const { id } = await params;
  return (
    <ProductDetailClient
      productId={id}
      canManage={hasPermission(session.actor, "master_data:manage")}
    />
  );
}
