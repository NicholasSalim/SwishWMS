import { Alert } from "@/components/ui/alert";
import { getReportPageContext } from "../_helpers";
import { UserActivityReportClient } from "./user-activity-report-client";

export default async function ReportsUserActivityPage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses laporan operasional.
      </Alert>
    );
  }

  return <UserActivityReportClient warehouses={warehouses} />;
}
