import { redirect } from "next/navigation";
import { PartnerFormClient } from "@/components/partners/partner-form-client";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";

export default async function NewCustomerPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "master_data:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengelola data pelanggan.
      </Alert>
    );
  }

  return <PartnerFormClient kind="customer" mode="create" />;
}
