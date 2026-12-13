"use client";

import { useState } from "react";
import Link from "next/link";
import { InboundTabs } from "@/components/inbound/inbound-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  PUTAWAY_STATUS_VALUES,
  type PutawayStatusValue,
} from "@/server/modules/inbound/putaway.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface PutawayRow {
  id: string;
  code: string;
  status: PutawayStatusValue;
  warehouse: { id: string; code: string; name: string };
  grn: { id: string; code: string } | null;
  product: { id: string; sku: string; name: string; baseUom: string };
  fromLocation: { id: string; code: string; name: string };
  toLocation: { id: string; code: string; name: string } | null;
  expectedQty: number;
  putawayQty: number;
  createdAt: string;
}

export function PutawayListClient({
  warehouses,
}: {
  warehouses: WarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { rows, pagination, setPage, loading, error } =
    usePaginatedList<PutawayRow>({
      endpoint: "/api/v1/putaway-tasks",
      dataKey: "tasks",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inbound.putLoadError,
      networkError: messages.common.networkError,
    });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inbound.putTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inbound.putSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InboundTabs active="putaway" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inbound.putSearchPlaceholder}
            aria-label={messages.inbound.putSearchPlaceholder}
          />
        </div>

        {warehouses.length > 1 ? (
          <select
            aria-label={messages.inventory.filterWarehouseAria}
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          aria-label={messages.inbound.putFilterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inbound.poAllStatuses}</option>
          {PUTAWAY_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inbound.putStatusLabels[st]}
            </option>
          ))}
        </select>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">{messages.inbound.putColCode}</th>
                <th className="px-4 py-3">{messages.inventory.colProduct}</th>
                <th className="px-4 py-3">{messages.inbound.putColRoute}</th>
                <th className="px-4 py-3">{messages.inbound.rcvColStatus}</th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.putColQty}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-36" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1 h-4 w-40" />
                      <Skeleton className="h-3 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-32" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-20" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-16" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inbound.putEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((task) => (
                  <tr
                    key={task.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/inbound/putaway/${task.id}`}
                        className="font-mono text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                      >
                        {task.code}
                      </Link>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {task.grn?.code ?? formatDateTimeId(task.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {task.product.name}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {task.product.sku}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {task.warehouse.code} · {task.fromLocation.code} →{" "}
                      {task.toLocation ? task.toLocation.code : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          task.status === "COMPLETED"
                            ? "default"
                            : task.status === "CANCELLED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {messages.inbound.putStatusLabels[task.status]}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {formatNumberId(task.expectedQty)} /{" "}
                      {formatNumberId(task.putawayQty)} {task.product.baseUom}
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
