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
  TRANSFER_STATUS_VALUES,
  type TransferStatusValue,
} from "@/server/modules/inventory-control/inventory-control.schema";

interface TransferRow {
  id: string;
  code: string;
  status: TransferStatusValue;
  notes: string | null;
  fromWarehouse: { id: string; code: string; name: string };
  itemCount: number;
  createdAt: string;
}

export function TransfersClient({
  warehouses,
  canExecute,
}: {
  warehouses: Array<{ id: string; code: string; name: string }>;
  canExecute: boolean;
}) {
  const { messages } = useAppPreferences();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { rows, pagination, setPage, loading, error } =
    usePaginatedList<TransferRow>({
      endpoint: "/api/v1/transfers",
      dataKey: "transfers",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inventoryControl.trfLoadError,
      networkError: messages.common.networkError,
      autoRefresh: false,
    });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventoryControl.trfTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inventoryControl.trfSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InventoryTabs active="transfers" />

        {canExecute ? (
          <Link
            href="/inventory/transfers/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.inventoryControl.trfNew}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inventoryControl.trfSearchPlaceholder}
            aria-label={messages.inventoryControl.trfSearchPlaceholder}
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
          aria-label={messages.inventoryControl.trfColStatus}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{messages.inventory.allStatuses}</option>
          {TRANSFER_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inventoryControl.trfStatusLabels[st]}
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
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.trfColCode}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.trfColWarehouse}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.trfColItems}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.trfColStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-36" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-16" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-20 rounded-full" /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {messages.inventoryControl.trfEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/inventory/transfers/${row.id}`}
                        className="font-mono text-xs font-semibold hover:underline"
                      >
                        {row.code}
                      </Link>
                      {row.notes ? (
                        <div className="text-xs text-muted-foreground">{row.notes}</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-mono font-medium">{row.fromWarehouse.code}</span>{" "}
                      <span className="text-muted-foreground">{row.fromWarehouse.name}</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{row.itemCount}</td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          row.status === "COMPLETED"
                            ? "default"
                            : row.status === "CANCELLED"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {messages.inventoryControl.trfStatusLabels[row.status]}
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
