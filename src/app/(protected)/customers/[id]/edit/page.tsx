import { requirePageSession } from "@/server/http/page";
import { PartnerFormClient } from "@/components/partners/partner-form-client";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";

export default async function EditCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola data pelanggan." />
    );
  }

  const { id } = await params;
  return <PartnerFormClient kind="customer" mode="edit" partnerId={id} />;
}
