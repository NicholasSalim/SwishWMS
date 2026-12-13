import { requirePageSession } from "@/server/http/page";
import { PartnerFormClient } from "@/components/partners/partner-form-client";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";

export default async function NewCustomerPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengelola data pelanggan.
      </Alert>
    );
  }

  return <PartnerFormClient kind="customer" mode="create" />;
}
