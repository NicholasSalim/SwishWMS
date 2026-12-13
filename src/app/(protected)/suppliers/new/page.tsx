import { requirePageSession } from "@/server/http/page";
import { PartnerFormClient } from "@/components/partners/partner-form-client";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";

export default async function NewSupplierPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengelola data pemasok." />
    );
  }

  return <PartnerFormClient kind="supplier" mode="create" />;
}
