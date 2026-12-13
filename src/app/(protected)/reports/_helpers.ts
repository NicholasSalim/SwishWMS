import {
  getAssignedWarehouses,
  requirePageSession,
  type WarehouseOption,
} from "@/server/http/page";
import { hasPermission } from "@/server/security/rbac";

export type ReportWarehouseOption = WarehouseOption;

export async function getReportPageContext(): Promise<{
  allowed: boolean;
  warehouses: ReportWarehouseOption[];
}> {
  const session = await requirePageSession();
  if (!hasPermission(session.actor, "report:read")) {
    return { allowed: false, warehouses: [] };
  }
  return { allowed: true, warehouses: await getAssignedWarehouses(session.actor) };
}
