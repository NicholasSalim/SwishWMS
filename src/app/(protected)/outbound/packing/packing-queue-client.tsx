"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Box, Search } from "lucide-react";
import { OutboundTabs } from "@/components/outbound/outbound-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeId } from "@/lib/format";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { DeliveryOrderStatusValue } from "@/server/modules/outbound/outbound.schema";

interface PackingQueueRow {
  id: string;
  code: string;
  status: DeliveryOrderStatusValue;
  warehouse: { id: string; code: string; name: string };
  stagingLocation: { id: string; code: string; name: string };
  salesOrder: {
    id: string;
    code: string;
    customer: { id: string; code: string; name: string };
  };
  itemCount: number;
  pickingTaskCount: number;
  packageCount: number;
  createdAt: string;
}

const PACKING_QUEUE_STATUSES: readonly DeliveryOrderStatusValue[] = [
  "PICKED",
  "CHECKING",
  "PACKED",
];

const PAGE_SIZE = 25;

export function PackingQueueClient({
  warehouses,
}: {
  warehouses: Array<{ id: string; code: string; name: string }>;
}) {
  const { messages } = useAppPreferences();
  const [rows, setRows] = useState<PackingQueueRow[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const reqSeqRef = useRef(0);

  const loadQueue = useCallback(
    async (signal?: AbortSignal, silent = false) => {
      const seq = ++reqSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const params = new URLSearchParams({
          queue: "packing",
          page: String(page),
          pageSize: String(PAGE_SIZE),
        });
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (warehouseFilter) params.set("warehouseId", warehouseFilter);
        if (statusFilter) params.set("status", statusFilter);

        const res = await fetch(
          `/api/v1/delivery-orders?${params.toString()}`,
          { cache: "no-store", signal },
        );
        const data = await res.json();
        if (signal?.aborted || seq !== reqSeqRef.current) return;

        if (!res.ok) {
          if (!silent) {
            setError(
              data?.error?.message ?? messagesRef.current.outbound.packQueueLoadError,
            );
          }
          return;
        }
        setRows(data.deliveryOrders ?? []);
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
        if (seq !== reqSeqRef.current) return;
        if (!silent) setError(messagesRef.current.common.networkError);
      } finally {
        if (!silent && !signal?.aborted && seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [page, debouncedSearch, warehouseFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadQueue(controller.signal);
    return () => controller.abort();
  }, [loadQueue]);

  useAutoRefresh(() => loadQueue(undefined, true));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.outbound.packQueueTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.outbound.packQueueSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <OutboundTabs active="packing" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[220px] sm:flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={messages.outbound.doSearchPlaceholder}
            className="pl-9"
          />
        </div>

        <select
          value={warehouseFilter}
          onChange={(e) => {
            setWarehouseFilter(e.target.value);
            setPage(1);
          }}
          aria-label={messages.outbound.soFilterWarehouseAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.outbound.soAllWarehouses}</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} — {w.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.outbound.soAllStatuses}</option>
          {PACKING_QUEUE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {messages.outbound.doStatusLabels[s]}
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
                  {messages.outbound.doColCode}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColCustomer}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColWarehouse}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColProgress}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColStatus}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {messages.outbound.tabPacking}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-4 py-3">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-muted-foreground"
                  >
                    {messages.outbound.packQueueEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/outbound/packing/${r.id}`}
                        className="font-mono text-xs font-semibold hover:underline"
                      >
                        {r.code}
                      </Link>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {r.salesOrder.code} · {formatDateTimeId(r.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">
                        {r.salesOrder.customer.name}
                      </div>
                      <div className="font-mono text-muted-foreground">
                        {r.salesOrder.customer.code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-mono font-medium">
                        {r.warehouse.code}
                      </div>
                      <div className="font-mono text-muted-foreground">
                        {r.stagingLocation.code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {r.itemCount} item · {r.packageCount} pkg
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={r.status === "PACKED" ? "default" : "outline"}
                      >
                        {messages.outbound.doStatusLabels[r.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/outbound/packing/${r.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent"
                      >
                        <Box className="h-3.5 w-3.5" />
                        {messages.outbound.tabPacking}
                      </Link>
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
            pageSize={pagination.pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            loading={loading}
            onPageChange={setPage}
          />
        </div>
      </Card>
    </div>
  );
}
