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
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  DO_STATUS_VALUES,
  type DeliveryOrderStatusValue,
} from "@/server/modules/outbound/outbound.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface DeliveryOrderRow {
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
  shipment: { id: string; code: string; suratJalanCode: string; status: string } | null;
  itemCount: number;
  pickingTaskCount: number;
  packageCount: number;
  createdAt: string;
}

const PAGE_SIZE = 25;

function doBadgeVariant(
  status: DeliveryOrderStatusValue,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "PACKED":
    case "DISPATCHED":
    case "DELIVERED":
      return "default";
    case "PICKING":
    case "PICKED":
    case "CHECKING":
      return "secondary";
    case "CANCELLED":
      return "destructive";
    case "OPEN":
      return "outline";
  }
}

export function DeliveryOrdersClient({
  warehouses,
  canManage,
}: {
  warehouses: WarehouseOption[];
  canManage: boolean;
}) {
  const { messages } = useAppPreferences();
  const [rows, setRows] = useState<DeliveryOrderRow[]>([]);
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

  const loadData = useCallback(async (silent = false) => {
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

      const res = await fetch(`/api/v1/delivery-orders?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) {
        if (!silent) {
          setError(data?.error?.message ?? messagesRef.current.outbound.doLoadError);
        }
        return;
      }
      setRows(data.deliveryOrders ?? []);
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
    void loadData();
  }, [loadData]);

  useAutoRefresh(() => loadData(true));

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, warehouseFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.outbound.doTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.outbound.doSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <OutboundTabs active="do" />

        {canManage ? (
          <Link
            href="/outbound/delivery-orders/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.outbound.doNew}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.outbound.doSearchPlaceholder}
            aria-label={messages.outbound.doSearchPlaceholder}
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
          aria-label={messages.outbound.doFilterStatusAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.outbound.soAllStatuses}</option>
          {DO_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.outbound.doStatusLabels[st]}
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
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-36" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-40" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-20 rounded-full" /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {messages.outbound.doEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/outbound/delivery-orders/${row.id}`}
                        className="font-mono text-xs font-semibold text-foreground hover:underline"
                      >
                        {row.code}
                      </Link>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.salesOrder.code}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{row.salesOrder.customer.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.salesOrder.customer.code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-mono font-medium">{row.warehouse.code}</div>
                      <div className="text-muted-foreground">
                        {row.stagingLocation.code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <div>
                        {row.pickingTaskCount} pick · {row.packageCount} pkg
                      </div>
                      {row.shipment ? (
                        <Link
                          href={`/outbound/shipments/${row.shipment.id}`}
                          className="font-mono text-foreground hover:underline"
                        >
                          {row.shipment.suratJalanCode}
                        </Link>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={doBadgeVariant(row.status)}>
                        {messages.outbound.doStatusLabels[row.status]}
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
