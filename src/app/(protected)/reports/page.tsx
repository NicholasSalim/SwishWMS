import { ServerAlert } from "@/components/ui/server-alert";
import { getReportPageContext } from "./_helpers";
import { StockReportClient } from "./stock-report-client";

export default async function ReportsStockPage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses laporan operasional." />
    );
  }

  return <StockReportClient warehouses={warehouses} />;
}
