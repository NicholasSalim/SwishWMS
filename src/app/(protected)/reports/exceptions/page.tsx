import { Alert } from "@/components/ui/alert";
import { getReportPageContext } from "../_helpers";
import { ExceptionsReportClient } from "./exceptions-report-client";

export default async function ReportsExceptionsPage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses laporan operasional.
      </Alert>
    );
  }

  return <ExceptionsReportClient warehouses={warehouses} />;
}
