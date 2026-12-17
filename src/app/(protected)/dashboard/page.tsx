import {
  canReadPartners,
  getInboundDefaultHref,
  getInventoryDefaultHref,
  getOutboundDefaultHref,
} from "@/lib/navigation-access";
import { requirePageSession } from "@/server/http/page";
import { getDashboardOperationalSummary } from "@/server/modules/reports/reports.service";
import { hasPermission } from "@/server/security/rbac";
import { DashboardClient } from "./dashboard-client";

export default async function DashboardPage() {
  const session = await requirePageSession();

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
      inboundHref={getInboundDefaultHref(actor.permissions)}
      outboundHref={getOutboundDefaultHref(actor.permissions)}
      inventoryHref={getInventoryDefaultHref(actor.permissions)}
      canReadReports={hasPermission(actor, "report:read")}
      canReadWarehouses={hasPermission(actor, "warehouse:read")}
      canReadMasterData={hasPermission(actor, "master_data:read")}
      canReadPartners={canReadPartners(actor.permissions)}
      canReadEmployees={hasPermission(actor, "employee:read")}
      canReadAuditLogs={hasPermission(actor, "audit_log:read")}
    />
  );
}
