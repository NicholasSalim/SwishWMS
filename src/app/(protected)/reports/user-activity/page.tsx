import { ServerAlert } from "@/components/ui/server-alert";
import { canAccessUserActivityReport } from "@/lib/navigation-access";
import { requirePageSession, getAssignedWarehouses } from "@/server/http/page";
import { UserActivityReportClient } from "./user-activity-report-client";

export default async function ReportsUserActivityPage() {
  const session = await requirePageSession();
  if (!canAccessUserActivityReport(session.actor.permissions)) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses laporan aktivitas pengguna." />
    );
  }

  const warehouses = await getAssignedWarehouses(session.actor);
  return <UserActivityReportClient warehouses={warehouses} />;
}
