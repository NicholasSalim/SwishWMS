import { redirect } from "next/navigation";
import { PartnerListClient } from "@/components/partners/partner-list-client";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";

export default async function CustomersPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  if (!hasPermission(session.actor, "master_data:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses data pelanggan.
      </Alert>
    );
  }

  return (
    <PartnerListClient
      kind="customer"
      canManage={hasPermission(session.actor, "master_data:manage")}
    />
  );
}
