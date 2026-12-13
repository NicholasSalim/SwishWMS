import { ServerAlert } from "@/components/ui/server-alert";
import { getReportPageContext } from "../_helpers";
import { MovementsReportClient } from "./movements-report-client";

export default async function ReportsMovementsPage() {
  const { allowed, warehouses } = await getReportPageContext();
  if (!allowed) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses laporan operasional." />
    );
  }

  return <MovementsReportClient warehouses={warehouses} />;
}
