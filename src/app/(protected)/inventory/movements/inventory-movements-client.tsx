"use client";

import { useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  MOVEMENT_TYPE_VALUES,
  STOCK_STATUS_VALUES,
  type MovementTypeValue,
  type StockStatusValue,
} from "@/server/modules/inventory/inventory.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface MovementRow {
  id: string;
  warehouse: { id: string; code: string; name: string };
  location: { id: string; code: string; name: string; type: string };
  product: { id: string; sku: string; name: string; baseUom: string };
  movementType: MovementTypeValue;
  status: StockStatusValue;
  qtyDelta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  referenceCode: string | null;
  reason: string | null;
  actor: { id: string; employeeCode: string; fullName: string } | null;
  createdAt: string;
}

export function InventoryMovementsClient({
  warehouses,
}: {
  warehouses: WarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { rows: movements, pagination, setPage, loading, error } =
    usePaginatedList<MovementRow>({
      endpoint: "/api/v1/inventory/movements",
      dataKey: "movements",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        movementType: typeFilter,
        status: statusFilter,
      },
      fallbackError: messages.inventory.loadMovementsError,
      networkError: messages.common.networkError,
      autoRefresh: false,
    });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventory.movementsTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inventory.movementsSubtitle}
        </p>
      </div>

      <InventoryTabs active="movements" />

      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={messages.inventory.searchMovementsPlaceholder}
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
          aria-label={messages.inventory.filterMovementTypeAria}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inventory.allMovementTypes}</option>
          {MOVEMENT_TYPE_VALUES.map((mt) => (
            <option key={mt} value={mt}>
              {messages.inventory.movementTypeLabels[mt]}
            </option>
          ))}
        </select>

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
                <th className="px-4 py-3">{messages.inventory.colTime}</th>
                <th className="px-4 py-3">{messages.inventory.colType}</th>
                <th className="px-4 py-3">{messages.inventory.colProduct}</th>
                <th className="px-4 py-3">
                  {messages.inventory.colWarehouseLocation}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colQtyDelta}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colBalanceAfter}
                </th>
                <th className="px-4 py-3">{messages.inventory.colReference}</th>
                <th className="px-4 py-3">{messages.inventory.colActor}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1 h-4 w-36" />
                      <Skeleton className="h-3 w-20" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-20" />
                    </td>
                  </tr>
                ))
              ) : movements.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inventory.emptyMovements}
                  </td>
                </tr>
              ) : (
                movements.map((row) => {
                  const isPositive = row.qtyDelta > 0;
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {formatDateTimeId(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">
                          {messages.inventory.movementTypeLabels[row.movementType]}
                        </Badge>
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {messages.inventory.statusLabels[row.status]}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {row.product.name}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {row.product.sku}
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
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-medium tabular-nums">
                        <span
                          className={
                            isPositive ? "text-emerald-500" : "text-destructive"
                          }
                        >
                          {isPositive ? "+" : ""}
                          {formatNumberId(row.qtyDelta)}
                        </span>{" "}
                        <span className="text-xs text-muted-foreground">
                          {row.product.baseUom}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                        {formatNumberId(row.balanceAfter)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-foreground">
                          {row.referenceCode ?? row.referenceId}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {row.referenceType}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.actor
                          ? `${row.actor.fullName} (${row.actor.employeeCode})`
                          : messages.inventory.systemActor}
                      </td>
                    </tr>
                  );
                })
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
