import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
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
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses katalog produk." />
    );
  }

  const { id } = await params;
  return (
    <ProductDetailClient
      productId={id}
      canManage={hasPermission(session.actor, "master_data:manage")}
      canPrint={
        hasPermission(session.actor, "document:print") ||
        hasPermission(session.actor, "master_data:manage")
      }
    />
  );
}
