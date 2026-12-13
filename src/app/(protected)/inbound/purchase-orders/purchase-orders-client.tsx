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
import { formatDateId } from "@/lib/format";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  PO_STATUS_VALUES,
  type PurchaseOrderStatusValue,
} from "@/server/modules/inbound/inbound.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface PurchaseOrderRow {
  id: string;
  code: string;
  warehouse: { id: string; code: string; name: string };
  supplier: { id: string; code: string; name: string };
  status: PurchaseOrderStatusValue;
  expectedDate: string | null;
  itemsCount: number;
  deliveriesCount: number;
  createdAt: string;
}

function poBadgeVariant(
  status: PurchaseOrderStatusValue,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "APPROVED":
    case "RECEIVED":
      return "default";
    case "PARTIALLY_RECEIVED":
      return "secondary";
    case "CANCELLED":
      return "destructive";
    case "DRAFT":
      return "outline";
  }
}

export function PurchaseOrdersClient({
  warehouses,
  canManage,
}: {
  warehouses: WarehouseOption[];
  canManage: boolean;
}) {
  const { messages } = useAppPreferences();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { rows, pagination, setPage, loading, error } =
    usePaginatedList<PurchaseOrderRow>({
      endpoint: "/api/v1/purchase-orders",
      dataKey: "purchaseOrders",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inbound.poLoadError,
      networkError: messages.common.networkError,
    });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inbound.poTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inbound.poSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InboundTabs active="po" />

        {canManage ? (
          <Link
            href="/inbound/purchase-orders/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.inbound.poCreate}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inbound.poSearchPlaceholder}
            aria-label={messages.inbound.poSearchPlaceholder}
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
          aria-label={messages.inbound.poFilterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inbound.poAllStatuses}</option>
          {PO_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inbound.poStatusLabels[st]}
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
                <th className="px-4 py-3">{messages.inbound.poColCode}</th>
                <th className="px-4 py-3">{messages.inbound.poColWarehouse}</th>
                <th className="px-4 py-3">{messages.inbound.poColSupplier}</th>
                <th className="px-4 py-3">{messages.inbound.poColStatus}</th>
                <th className="px-4 py-3">{messages.inbound.poColExpected}</th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.poColItems}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-36" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-40" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-16" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inbound.poEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((po) => (
                  <tr
                    key={po.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/inbound/purchase-orders/${po.id}`}
                        className="font-mono text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                      >
                        {po.code}
                      </Link>
                      <div className="text-[11px] text-muted-foreground">
                        {formatDateId(po.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {po.warehouse.code}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {po.supplier.name}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {po.supplier.code}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={poBadgeVariant(po.status)}>
                        {messages.inbound.poStatusLabels[po.status]}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      {po.expectedDate ? formatDateId(po.expectedDate) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-muted-foreground tabular-nums">
                      {po.itemsCount} / {po.deliveriesCount}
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
