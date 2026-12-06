import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/http/route";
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
  return (
    <DashboardClient
      fullName={actor.fullName}
      employeeCode={actor.employeeCode}
      roles={actor.roles}
      warehousesCount={actor.warehouseIds.size}
      permissionsCount={actor.permissions.size}
      canReadInbound={
        hasPermission(actor, "po:read") ||
        hasPermission(actor, "inbound_delivery:manage") ||
        hasPermission(actor, "receiving:execute") ||
        hasPermission(actor, "putaway:execute")
      }
      canReadInventory={hasPermission(actor, "inventory:read")}
      canReadWarehouses={hasPermission(actor, "warehouse:read")}
      canReadMasterData={hasPermission(actor, "master_data:read")}
      canReadEmployees={hasPermission(actor, "employee:read")}
      canReadAuditLogs={hasPermission(actor, "audit_log:read")}
    />
  );
}
