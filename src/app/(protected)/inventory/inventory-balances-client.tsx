"use client";

import { useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { formatNumberId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  STOCK_STATUS_VALUES,
  type StockStatusValue,
} from "@/server/modules/inventory/inventory.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface BalanceRow {
  id: string;
  warehouse: { id: string; code: string; name: string };
  location: {
    id: string;
    code: string;
    name: string;
    level: string;
    type: string;
  };
  product: {
    id: string;
    sku: string;
    name: string;
    baseUom: string;
    minStock: number;
  };
  status: StockStatusValue;
  qtyOnHand: number;
  qtyReserved: number;
  qtyAvailable: number;
  updatedAt: string;
}

interface SummaryTotals {
  totalOnHand: number;
  totalReserved: number;
  totalAvailable: number;
  totalQuarantine: number;
  totalDamaged: number;
}

function statusBadgeVariant(
  status: StockStatusValue,
): "default" | "destructive" | "secondary" | "outline" {
  switch (status) {
    case "AVAILABLE":
      return "default";
    case "QUARANTINE":
      return "secondary";
    case "DAMAGED":
      return "destructive";
    case "STAGED":
      return "outline";
    case "IN_TRANSIT":
      return "outline";
  }
}

export function InventoryBalancesClient({
  warehouses,
}: {
  warehouses: WarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const [summary, setSummary] = useState<SummaryTotals>({
    totalOnHand: 0,
    totalReserved: 0,
    totalAvailable: 0,
    totalQuarantine: 0,
    totalDamaged: 0,
  });
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { rows: balances, pagination, setPage, loading, error } =
    usePaginatedList<BalanceRow>({
      endpoint: "/api/v1/inventory/balances",
      dataKey: "balances",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inventory.loadBalancesError,
      networkError: messages.common.networkError,
      autoRefresh: false,
      onSuccess: (payload) => {
        if (payload.summary) setSummary(payload.summary as SummaryTotals);
      },
    });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventory.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inventory.subtitle}
        </p>
      </div>

      <InventoryTabs active="balances" />

      {/* Summary KPI cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            label: messages.inventory.summaryOnHand,
            value: summary.totalOnHand,
          },
          {
            label: messages.inventory.summaryAvailable,
            value: summary.totalAvailable,
          },
          {
            label: messages.inventory.summaryReserved,
            value: summary.totalReserved,
          },
          {
            label: messages.inventory.summaryQuarantine,
            value: summary.totalQuarantine,
          },
          {
            label: messages.inventory.summaryDamaged,
            value: summary.totalDamaged,
          },
        ].map((metric) => (
          <Card key={metric.label}>
            <CardHeader className="pb-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {metric.label}
              </span>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-7 w-20" />
              ) : (
                <p className="text-xl font-semibold tabular-nums">
                  {formatNumberId(metric.value)}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={messages.inventory.searchBalancesPlaceholder}
          className="sm:max-w-xs"
        />

        {warehouses.length > 1 ? (
          <select
            aria-label={messages.inventory.filterWarehouseAria}
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">{messages.inventory.allWarehouses}</option>
            {warehouses.map((wh) => (
              <option key={wh.id} value={wh.id}>
                {wh.code} — {wh.name}
              </option>
            ))}
          </select>
        ) : null}

        <select
          aria-label={messages.inventory.filterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inventory.allStatuses}</option>
          {STOCK_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inventory.statusLabels[st]}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">{messages.inventory.colProduct}</th>
                <th className="px-4 py-3">
                  {messages.inventory.colWarehouseLocation}
                </th>
                <th className="px-4 py-3">{messages.inventory.colStatus}</th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colOnHand}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colReserved}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colAvailable}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1.5 h-4 w-44" />
                      <Skeleton className="h-3 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1.5 h-4 w-28" />
                      <Skeleton className="h-3 w-20" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-20" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-14" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-14" />
                    </td>
                  </tr>
                ))
              ) : balances.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inventory.emptyBalances}
                  </td>
                </tr>
              ) : (
                balances.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {row.product.name}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.product.sku} · {row.product.baseUom}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-medium text-foreground">
                        {row.warehouse.code} / {row.location.code}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {row.location.name}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {messages.inventory.statusLabels[row.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatNumberId(row.qtyOnHand)}{" "}
                      <span className="text-xs text-muted-foreground">
                        {row.product.baseUom}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                      {formatNumberId(row.qtyReserved)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">
                      {formatNumberId(row.qtyAvailable)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-border px-4 py-3">
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            pageSize={pagination.pageSize}
            onPageChange={setPage}
          />
        </div>
      </Card>
    </div>
  );
}
