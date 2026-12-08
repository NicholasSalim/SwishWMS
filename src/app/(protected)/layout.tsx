import { redirect } from "next/navigation";
import { AppSidebarShell } from "@/components/layout/app-sidebar-shell";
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
  const canReadInbound =
    hasPermission(actor, "po:read") ||
    hasPermission(actor, "inbound_delivery:manage") ||
    hasPermission(actor, "receiving:execute") ||
    hasPermission(actor, "putaway:execute");
  const canReadOutbound =
    hasPermission(actor, "so:read") ||
    hasPermission(actor, "do:manage") ||
    hasPermission(actor, "picking:execute") ||
    hasPermission(actor, "checking:verify") ||
    hasPermission(actor, "packing:execute") ||
    hasPermission(actor, "dispatch:post");
  const canReadInventory =
    hasPermission(actor, "inventory:read") ||
    hasPermission(actor, "stock_count:execute") ||
    hasPermission(actor, "stock_count:approve") ||
    hasPermission(actor, "inventory.adjustment:create") ||
    hasPermission(actor, "inventory.adjustment:approve") ||
    hasPermission(actor, "transfer:execute") ||
    hasPermission(actor, "return:manage");
  const canReadWarehouses = hasPermission(actor, "warehouse:read");
  const canReadMasterData = hasPermission(actor, "master_data:read");
  const canReadEmployees = hasPermission(actor, "employee:read");
  const canReadAuditLogs = hasPermission(actor, "audit_log:read");
  const canReadReports = hasPermission(actor, "report:read");

  return (
    <AppSidebarShell
      actor={{
        fullName: actor.fullName,
        employeeCode: actor.employeeCode,
        email: actor.email,
      }}
      canReadInbound={canReadInbound}
      canReadOutbound={canReadOutbound}
      canReadInventory={canReadInventory}
      canReadReports={canReadReports}
      canReadWarehouses={canReadWarehouses}
      canReadMasterData={canReadMasterData}
      canReadEmployees={canReadEmployees}
      canReadAuditLogs={canReadAuditLogs}
    >
      {children}
    </AppSidebarShell>
  );
}
