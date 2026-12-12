"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { OutboundTabs } from "@/components/outbound/outbound-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateId, formatNumberId } from "@/lib/format";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  SO_STATUS_VALUES,
  type SalesOrderStatusValue,
} from "@/server/modules/outbound/outbound.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface SalesOrderRow {
  id: string;
  code: string;
  warehouse: { id: string; code: string; name: string };
  customer: { id: string; code: string; name: string };
  status: SalesOrderStatusValue;
  expectedDate: string | null;
  customerPoRef: string | null;
  itemCount: number;
  totalOrderedBase: number;
  totalReservedBase: number;
  totalDispatchedBase: number;
  createdAt: string;
}

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 25;

function soBadgeVariant(
  status: SalesOrderStatusValue,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "APPROVED":
    case "FULFILLED":
      return "default";
    case "PARTIALLY_FULFILLED":
      return "secondary";
    case "CANCELLED":
      return "destructive";
    case "DRAFT":
      return "outline";
  }
}

export function SalesOrdersClient({
  warehouses,
  canManage,
}: {
  warehouses: WarehouseOption[];
  canManage: boolean;
}) {
  const { messages } = useAppPreferences();
  const [rows, setRows] = useState<SalesOrderRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const requestSeqRef = useRef(0);

  const loadSalesOrders = useCallback(
    async (signal?: AbortSignal, silent = false) => {
      const seq = ++requestSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(PAGE_SIZE),
        });
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (warehouseFilter) params.set("warehouseId", warehouseFilter);
        if (statusFilter) params.set("status", statusFilter);

        const res = await fetch(`/api/v1/sales-orders?${params.toString()}`, {
          cache: "no-store",
          signal,
        });
        const data = await res.json();
        if (signal?.aborted || seq !== requestSeqRef.current) return;

        if (!res.ok) {
          if (!silent) {
            setError(
              data?.error?.message ?? messagesRef.current.outbound.soLoadError,
            );
          }
          return;
        }

        setRows(data.salesOrders ?? []);
        setPagination(
          data.pagination ?? {
            page,
            pageSize: PAGE_SIZE,
            total: 0,
            totalPages: 1,
          },
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        if (!silent) setError(messagesRef.current.common.networkError);
      } finally {
        if (!silent && !signal?.aborted && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [page, debouncedSearch, warehouseFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadSalesOrders(controller.signal);
    return () => controller.abort();
  }, [loadSalesOrders]);

  useAutoRefresh(() => loadSalesOrders(undefined, true));

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, warehouseFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.outbound.soTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.outbound.soSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <OutboundTabs active="so" />

        {canManage ? (
          <Link
            href="/outbound/sales-orders/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.outbound.soNew}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.outbound.soSearchPlaceholder}
            aria-label={messages.outbound.soSearchPlaceholder}
          />
        </div>

        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          aria-label={messages.outbound.soFilterWarehouseAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.outbound.soAllWarehouses}</option>
          {warehouses.map((wh) => (
            <option key={wh.id} value={wh.id}>
              {wh.code} — {wh.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label={messages.outbound.soFilterStatusAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.outbound.soAllStatuses}</option>
          {SO_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.outbound.soStatusLabels[st]}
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
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColCode}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColCustomer}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColWarehouse}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColItems}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColExpectedDate}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColStatus}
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
                      <Skeleton className="h-4 w-40" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.outbound.soEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((so) => (
                  <tr
                    key={so.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/outbound/sales-orders/${so.id}`}
                        className="font-mono text-xs font-semibold text-foreground hover:underline"
                      >
                        {so.code}
                      </Link>
                      {so.customerPoRef ? (
                        <div className="text-xs text-muted-foreground">
                          {messages.outbound.soRefPrefix}: {so.customerPoRef}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{so.customer.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {so.customer.code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-mono font-medium">
                        {so.warehouse.code}
                      </span>{" "}
                      <span className="text-muted-foreground">
                        {so.warehouse.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">
                        {so.itemCount} {messages.outbound.soItemCountUnit} ·{" "}
                        {formatNumberId(so.totalOrderedBase)}
                      </div>
                      <div className="text-muted-foreground">
                        {messages.outbound.soColReserved}:{" "}
                        {formatNumberId(so.totalReservedBase)} ·{" "}
                        {messages.outbound.soColDispatched}:{" "}
                        {formatNumberId(so.totalDispatchedBase)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {so.expectedDate ? formatDateId(so.expectedDate) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={soBadgeVariant(so.status)}>
                        {messages.outbound.soStatusLabels[so.status]}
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
