import { Alert } from "@/components/ui/alert";
import { getReportPageContext } from "./_helpers";
import { StockReportClient } from "./stock-report-client";

export default async function ReportsStockPage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses laporan operasional.
      </Alert>
    );
  }

  return <StockReportClient warehouses={warehouses} />;
}
