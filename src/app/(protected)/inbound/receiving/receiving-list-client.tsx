"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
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

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 25;

export function ReceivingListClient({
  warehouses,
  canExecute,
}: {
  warehouses: WarehouseOption[];
  canExecute: boolean;
}) {
  const { messages } = useAppPreferences();
  const [rows, setRows] = useState<ReceivingRow[]>([]);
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

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, warehouseFilter, statusFilter]);

  const loadData = useCallback(
    async (targetPage: number, signal?: AbortSignal, silent = false) => {
      const seq = ++requestSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(PAGE_SIZE),
        });
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (warehouseFilter) params.set("warehouseId", warehouseFilter);
        if (statusFilter) params.set("status", statusFilter);

        const res = await fetch(`/api/v1/receivings?${params.toString()}`, {
          signal,
        });
        const payload = (await res.json()) as {
          receivings?: ReceivingRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;
        if (!res.ok) {
          if (!silent) {
            setError(
              payload.error?.message ?? messagesRef.current.inbound.rcvLoadError,
            );
          }
          return;
        }
        setRows(payload.receivings ?? []);
        if (payload.pagination) setPagination(payload.pagination);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        if (!silent) setError(messagesRef.current.common.networkError);
      } finally {
        if (!silent && seq === requestSeqRef.current) setLoading(false);
      }
    },
    [debouncedSearch, warehouseFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [page, loadData]);

  useAutoRefresh(() => loadData(page, undefined, true));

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
