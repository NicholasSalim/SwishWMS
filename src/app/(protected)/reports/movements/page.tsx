import { Alert } from "@/components/ui/alert";
import { getReportPageContext } from "../_helpers";
import { MovementsReportClient } from "./movements-report-client";

export default async function ReportsMovementsPage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses laporan operasional.
      </Alert>
    );
  }

  return <MovementsReportClient warehouses={warehouses} />;
}
