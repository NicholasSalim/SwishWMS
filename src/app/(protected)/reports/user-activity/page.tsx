import { ServerAlert } from "@/components/ui/server-alert";
import { getReportPageContext } from "../_helpers";
import { UserActivityReportClient } from "./user-activity-report-client";

export default async function ReportsUserActivityPage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses laporan operasional." />
    );
  }

  return <UserActivityReportClient warehouses={warehouses} />;
}
