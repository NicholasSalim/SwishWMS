import { ServerAlert } from "@/components/ui/server-alert";
import { getReportPageContext } from "../_helpers";
import { PerformanceReportClient } from "./performance-report-client";

export default async function ReportsPerformancePage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses laporan operasional." />
    );
  }

  return <PerformanceReportClient warehouses={warehouses} />;
}
