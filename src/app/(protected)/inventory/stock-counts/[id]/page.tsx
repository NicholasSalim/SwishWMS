import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getStockCountById } from "@/server/modules/inventory-control/stock-count.service";
import { hasPermission } from "@/server/security/rbac";
import { StockCountDetailClient } from "./stock-count-detail-client";

export default async function StockCountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let stockCount;
  try {
    stockCount = await getStockCountById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Stock opname tidak ditemukan."}
      </Alert>
    );
  }

  return (
    <StockCountDetailClient
      stockCount={{
        id: stockCount.id,
        code: stockCount.code,
        type: stockCount.type,
        isBlind: stockCount.isBlind,
        hideSystemQty: stockCount.hideSystemQty,
        status: stockCount.status,
        notes: stockCount.notes,
        warehouse: stockCount.warehouse,
        adjustments: stockCount.adjustments.map((a) => ({
          id: a.id,
          code: a.code,
          status: a.status,
        })),
        items: stockCount.items,
      }}
      canExecute={hasPermission(session.actor, "stock_count:execute")}
      canApprove={hasPermission(session.actor, "stock_count:approve")}
      canInvestigate={
        hasPermission(session.actor, "stock_count:approve") ||
        hasPermission(session.actor, "discrepancy:investigate")
      }
    />
  );
}
