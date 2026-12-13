"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  ADJUSTMENT_STATUS_VALUES,
  type AdjustmentStatusValue,
} from "@/server/modules/inventory-control/inventory-control.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface AdjustmentRow {
  id: string;
  code: string;
  status: AdjustmentStatusValue;
  reason: string;
  warehouse: { id: string; code: string; name: string };
  stockCount: { id: string; code: string } | null;
  requestedBy: { employeeCode: string; fullName: string };
  itemCount: number;
  createdAt: string;
}

export function AdjustmentsClient({
  warehouses,
  canCreate,
}: {
  warehouses: WarehouseOption[];
  canCreate: boolean;
}) {
  const { messages } = useAppPreferences();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { rows, pagination, setPage, loading, error } =
    usePaginatedList<AdjustmentRow>({
      endpoint: "/api/v1/adjustments",
      dataKey: "adjustments",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inventoryControl.adjLoadError,
      networkError: messages.common.networkError,
      autoRefresh: false,
    });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventoryControl.adjTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inventoryControl.adjSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InventoryTabs active="adjustments" />

        {canCreate ? (
          <Link
            href="/inventory/adjustments/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.inventoryControl.adjNew}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inventoryControl.adjSearchPlaceholder}
            aria-label={messages.inventoryControl.adjSearchPlaceholder}
          />
        </div>

        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          aria-label={messages.inventory.filterWarehouseAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{messages.inventory.allWarehouses}</option>
          {warehouses.map((wh) => (
            <option key={wh.id} value={wh.id}>
              {wh.code} — {wh.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label={messages.inventoryControl.adjColStatus}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{messages.inventory.allStatuses}</option>
          {ADJUSTMENT_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inventoryControl.adjStatusLabels[st]}
            </option>
          ))}
        </select>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjColCode}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjColWarehouse}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjColReason}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjColRequester}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjColStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-36" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-48" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-24 rounded-full" /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {messages.inventoryControl.adjEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/inventory/adjustments/${row.id}`}
                        className="font-mono text-xs font-semibold hover:underline"
                      >
                        {row.code}
                      </Link>
                      {row.stockCount ? (
                        <div className="font-mono text-xs text-muted-foreground">
                          {row.stockCount.code}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-mono font-medium">{row.warehouse.code}</span>{" "}
                      <span className="text-muted-foreground">{row.warehouse.name}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>{row.reason}</div>
                      <div className="text-muted-foreground">{row.itemCount} item</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {row.requestedBy.fullName}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          row.status === "POSTED" || row.status === "APPROVED"
                            ? "default"
                            : row.status === "REJECTED"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {messages.inventoryControl.adjStatusLabels[row.status]}
                      </Badge>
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
