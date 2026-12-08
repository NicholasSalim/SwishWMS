import { Alert } from "@/components/ui/alert";
import { getReportPageContext } from "../_helpers";
import { PerformanceReportClient } from "./performance-report-client";

export default async function ReportsPerformancePage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses laporan operasional.
      </Alert>
    );
  }

  return <PerformanceReportClient warehouses={warehouses} />;
}
