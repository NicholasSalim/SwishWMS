"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { OutboundTabs } from "@/components/outbound/outbound-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumberId } from "@/lib/format";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  PICKING_STATUS_VALUES,
  type PickingTaskStatusValue,
} from "@/server/modules/outbound/outbound.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface PickingRow {
  id: string;
  code: string;
  status: PickingTaskStatusValue;
  warehouse: { id: string; code: string; name: string };
  deliveryOrder: {
    id: string;
    code: string;
    salesOrder: { code: string; customer: { name: string } };
  };
  product: { id: string; sku: string; name: string; baseUom: string };
  fromLocation: { id: string; code: string; name: string };
  toLocation: { id: string; code: string; name: string };
  requiredBaseQty: number;
  pickedBaseQty: number;
}

const PAGE_SIZE = 25;

export function PickingListClient({
  warehouses,
}: {
  warehouses: WarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const [rows, setRows] = useState<PickingRow[]>([]);
  const [pagination, setPagination] = useState({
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
  const reqSeqRef = useRef(0);

  const loadTasks = useCallback(async (silent = false) => {
    const seq = ++reqSeqRef.current;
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

      const res = await fetch(`/api/v1/picking-tasks?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) {
        if (!silent) {
          setError(data?.error?.message ?? messagesRef.current.outbound.pickLoadError);
        }
        return;
      }
      setRows(data.pickingTasks ?? []);
      setPagination(
        data.pagination ?? { page, pageSize: PAGE_SIZE, total: 0, totalPages: 1 },
      );
    } catch {
      if (seq !== reqSeqRef.current) return;
      if (!silent) setError(messagesRef.current.common.networkError);
    } finally {
      if (!silent && seq === reqSeqRef.current) setLoading(false);
    }
  }, [page, debouncedSearch, warehouseFilter, statusFilter]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  useAutoRefresh(() => loadTasks(true));

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, warehouseFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.outbound.pickTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.outbound.pickSubtitle}
        </p>
      </div>

      <OutboundTabs active="picking" />

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.outbound.pickSearchPlaceholder}
            aria-label={messages.outbound.pickSearchPlaceholder}
          />
        </div>

        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          aria-label={messages.outbound.soFilterWarehouseAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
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
          aria-label={messages.outbound.pickFilterStatusAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{messages.outbound.soAllStatuses}</option>
          {PICKING_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.outbound.pickStatusLabels[st]}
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
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColCode}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColProduct}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColRoute}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColQty}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-36" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-40" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-20 rounded-full" /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {messages.outbound.pickEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/outbound/picking/${row.id}`}
                        className="font-mono text-xs font-semibold hover:underline"
                      >
                        {row.code}
                      </Link>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.deliveryOrder.code}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{row.product.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.product.sku}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {row.fromLocation.code} → {row.toLocation.code}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatNumberId(row.pickedBaseQty)} /{" "}
                      {formatNumberId(row.requiredBaseQty)} {row.product.baseUom}
                    </td>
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
                        {messages.outbound.pickStatusLabels[row.status]}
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
