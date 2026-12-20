import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { parseRouteId } from "@/server/http/route";
import { getStockCountById } from "@/server/modules/inventory-control/stock-count.service";
import { hasPermission } from "@/server/security/rbac";
import { StockCountDetailClient } from "./stock-count-detail-client";

export default async function StockCountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  const { id } = await params;
  let stockCount;
  try {
    stockCount = await getStockCountById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error ? err.message : "Stock opname tidak ditemukan."
        }
      />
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
      canApprove={
        hasPermission(session.actor, "stock_count:approve") &&
        stockCount.canActorApproveBySoD
      }
      canInvestigate={
        hasPermission(session.actor, "stock_count:approve") ||
        hasPermission(session.actor, "discrepancy:investigate")
      }
    />
  );
}
