import { PartnerListClient } from "@/components/partners/partner-list-client";
import { ServerAlert } from "@/components/ui/server-alert";
import { canReadPartners } from "@/lib/navigation-access";
import { requirePageSession } from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";

export default async function CustomersPage() {
  const session = await requirePageSession();

  if (!canReadPartners(session.actor.permissions)) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses data pelanggan." />
    );
  }

  return (
    <PartnerListClient
      kind="customer"
      canManage={hasPermission(session.actor, "master_data:manage")}
    />
  );
}
