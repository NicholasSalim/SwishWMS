import { redirect } from "next/navigation";
import { AppSidebarShell } from "@/components/layout/app-sidebar-shell";
import { ActorPermissionsProvider } from "@/components/providers/actor-permissions";
import {
  canReadPartners,
  getInboundDefaultHref,
  getInventoryDefaultHref,
  getOutboundDefaultHref,
} from "@/lib/navigation-access";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  const { actor } = session;
  const inboundHref = getInboundDefaultHref(actor.permissions);
  const outboundHref = getOutboundDefaultHref(actor.permissions);
  const inventoryHref = getInventoryDefaultHref(actor.permissions);
  const canReadWarehouses = hasPermission(actor, "warehouse:read");
  const canReadMasterData = hasPermission(actor, "master_data:read");
  const canReadPartnersNav = canReadPartners(actor.permissions);
  const canReadEmployees = hasPermission(actor, "employee:read");
  const canReadAuditLogs = hasPermission(actor, "audit_log:read");
  const canReadReports = hasPermission(actor, "report:read");

  return (
    <ActorPermissionsProvider permissions={Array.from(actor.permissions)}>
      <AppSidebarShell
        actor={{
          fullName: actor.fullName,
          employeeCode: actor.employeeCode,
          email: actor.email,
        }}
        inboundHref={inboundHref}
        outboundHref={outboundHref}
        inventoryHref={inventoryHref}
        canReadReports={canReadReports}
        canReadWarehouses={canReadWarehouses}
        canReadMasterData={canReadMasterData}
        canReadPartners={canReadPartnersNav}
        canReadEmployees={canReadEmployees}
        canReadAuditLogs={canReadAuditLogs}
      >
        {children}
      </AppSidebarShell>
    </ActorPermissionsProvider>
  );
}
