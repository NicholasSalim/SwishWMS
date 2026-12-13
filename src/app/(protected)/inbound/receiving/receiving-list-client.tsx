"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { InboundTabs } from "@/components/inbound/inbound-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeId } from "@/lib/format";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  RECEIVING_STATUS_VALUES,
  type ReceivingStatusValue,
} from "@/server/modules/inbound/receiving.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface ReceivingRow {
  id: string;
  code: string;
  status: ReceivingStatusValue;
  warehouse: { id: string; code: string; name: string };
  inboundDelivery: {
    id: string;
    code: string;
    purchaseOrder: {
      id: string;
      code: string;
      supplier: { id: string; code: string; name: string };
    };
  };
  receivingLocation: { id: string; code: string; name: string };
  grn: { id: string; code: string; confirmedAt: string } | null;
  itemsCount: number;
  discrepanciesCount: number;
  createdAt: string;
}

export function ReceivingListClient({
  warehouses,
  canExecute,
}: {
  warehouses: WarehouseOption[];
  canExecute: boolean;
}) {
  const { messages } = useAppPreferences();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { rows, pagination, setPage, loading, error } =
    usePaginatedList<ReceivingRow>({
      endpoint: "/api/v1/receivings",
      dataKey: "receivings",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inbound.rcvLoadError,
      networkError: messages.common.networkError,
    });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inbound.rcvTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inbound.rcvSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InboundTabs active="receiving" />

        {canExecute ? (
          <Link
            href="/inbound/receiving/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.inbound.rcvCreate}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inbound.rcvSearchPlaceholder}
            aria-label={messages.inbound.rcvSearchPlaceholder}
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
          aria-label={messages.inbound.rcvFilterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inbound.poAllStatuses}</option>
          {RECEIVING_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inbound.rcvStatusLabels[st]}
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
                <th className="px-4 py-3">{messages.inbound.rcvColCode}</th>
                <th className="px-4 py-3">
                  {messages.inbound.rcvColDeliveryPo}
                </th>
                <th className="px-4 py-3">{messages.inbound.rcvColLocation}</th>
                <th className="px-4 py-3">{messages.inbound.rcvColStatus}</th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.rcvColItems}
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
                      <Skeleton className="mb-1 h-4 w-32" />
                      <Skeleton className="h-3 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-24" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-12" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inbound.rcvEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/inbound/receiving/${row.id}`}
                        className="font-mono text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                      >
                        {row.code}
                      </Link>
                      {row.grn ? (
                        <div className="font-mono text-[11px] text-emerald-500">
                          {row.grn.code}
                        </div>
                      ) : (
                        <div className="text-[11px] text-muted-foreground">
                          {formatDateTimeId(row.createdAt)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-foreground">
                        {row.inboundDelivery.code} ·{" "}
                        {row.inboundDelivery.purchaseOrder.code}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {row.inboundDelivery.purchaseOrder.supplier.name}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {row.warehouse.code} / {row.receivingLocation.code}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          row.status === "CONFIRMED"
                            ? "default"
                            : row.status === "CANCELLED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {messages.inbound.rcvStatusLabels[row.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-muted-foreground tabular-nums">
                      {row.itemsCount} / {row.discrepanciesCount}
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
