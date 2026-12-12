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
  SHIPMENT_STATUS_VALUES,
  type ShipmentStatusValue,
} from "@/server/modules/outbound/outbound.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface ShipmentRow {
  id: string;
  code: string;
  suratJalanCode: string;
  status: ShipmentStatusValue;
  carrierName: string | null;
  vehicleNumber: string | null;
  driverName: string | null;
  warehouse: { id: string; code: string; name: string };
  deliveryOrder: {
    id: string;
    code: string;
    packageCount: number;
    salesOrder: { code: string; customer: { code: string; name: string } };
  };
}

const PAGE_SIZE = 25;

export function ShipmentsClient({
  warehouses,
  canDispatch,
}: {
  warehouses: WarehouseOption[];
  canDispatch: boolean;
}) {
  const { messages } = useAppPreferences();
  const [rows, setRows] = useState<ShipmentRow[]>([]);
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

      const res = await fetch(`/api/v1/shipments?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) {
        if (!silent) {
          setError(data?.error?.message ?? messagesRef.current.outbound.shipLoadError);
        }
        return;
      }
      setRows(data.shipments ?? []);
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
          {messages.outbound.shipTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.outbound.shipSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <OutboundTabs active="shipments" />

        {canDispatch ? (
          <Link
            href="/outbound/shipments/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.outbound.shipNew}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.outbound.shipSearchPlaceholder}
            aria-label={messages.outbound.shipSearchPlaceholder}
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
          aria-label={messages.outbound.shipFilterStatusAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{messages.outbound.soAllStatuses}</option>
          {SHIPMENT_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.outbound.shipStatusLabels[st]}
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
                <th className="px-4 py-3 font-medium">{messages.outbound.shipColCode}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.shipColDoCustomer}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.shipColCarrier}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.shipColStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-40" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-44" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-20 rounded-full" /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {messages.outbound.shipEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/outbound/shipments/${row.id}`}
                        className="font-mono text-xs font-semibold hover:underline"
                      >
                        {row.suratJalanCode}
                      </Link>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.code} · {row.warehouse.code}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{row.deliveryOrder.salesOrder.customer.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.deliveryOrder.code} · {row.deliveryOrder.packageCount} pkg
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <div>{row.carrierName ?? "—"}</div>
                      <div>{row.vehicleNumber ?? ""}{row.driverName ? ` · ${row.driverName}` : ""}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          row.status === "DELIVERED" || row.status === "DISPATCHED"
                            ? "default"
                            : row.status === "FAILED" || row.status === "CANCELLED"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {messages.outbound.shipStatusLabels[row.status]}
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
