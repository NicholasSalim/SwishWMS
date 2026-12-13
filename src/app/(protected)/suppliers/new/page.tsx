import { requirePageSession } from "@/server/http/page";
import { PartnerFormClient } from "@/components/partners/partner-form-client";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";

export default async function NewSupplierPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengelola data pemasok.
      </Alert>
    );
  }

  return <PartnerFormClient kind="supplier" mode="create" />;
}
