import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/http/route";
import { getDashboardOperationalSummary } from "@/server/modules/reports/reports.service";
import { hasPermission } from "@/server/security/rbac";
import { DashboardClient } from "./dashboard-client";

export default async function DashboardPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  const { actor } = session;
  const operationalSummary = await getDashboardOperationalSummary(actor);

  return (
    <DashboardClient
      fullName={actor.fullName}
      employeeCode={actor.employeeCode}
      roles={actor.roles}
      warehousesCount={actor.warehouseIds.size}
      permissionsCount={actor.permissions.size}
      pendingTasks={operationalSummary.tasks}
      canReadInbound={
        hasPermission(actor, "po:read") ||
        hasPermission(actor, "inbound_delivery:manage") ||
        hasPermission(actor, "receiving:execute") ||
        hasPermission(actor, "putaway:execute")
      }
      canReadOutbound={
        hasPermission(actor, "so:read") ||
        hasPermission(actor, "do:manage") ||
        hasPermission(actor, "picking:execute") ||
        hasPermission(actor, "checking:verify") ||
        hasPermission(actor, "packing:execute") ||
        hasPermission(actor, "dispatch:post")
      }
      canReadInventory={
        hasPermission(actor, "inventory:read") ||
        hasPermission(actor, "stock_count:execute") ||
        hasPermission(actor, "stock_count:approve") ||
        hasPermission(actor, "inventory.adjustment:create") ||
        hasPermission(actor, "inventory.adjustment:approve") ||
        hasPermission(actor, "transfer:execute") ||
        hasPermission(actor, "return:manage")
      }
      canReadReports={hasPermission(actor, "report:read")}
      canReadWarehouses={hasPermission(actor, "warehouse:read")}
      canReadMasterData={hasPermission(actor, "master_data:read")}
      canReadEmployees={hasPermission(actor, "employee:read")}
      canReadAuditLogs={hasPermission(actor, "audit_log:read")}
    />
  );
}
