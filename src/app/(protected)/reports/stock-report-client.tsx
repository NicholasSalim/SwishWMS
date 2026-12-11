"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Printer, Search } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { ReportTabs } from "@/components/reports/report-tabs";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { downloadCsv } from "@/lib/csv";
import { formatNumberId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { ReportWarehouseOption } from "./_helpers";

interface StockReportRow {
  id: string;
  warehouse: { id: string; code: string; name: string };
  location: { id: string; code: string; name: string; type: string };
  product: {
    id: string;
    sku: string;
    name: string;
    baseUom: string;
    minStock: number;
  };
  status: string;
  qtyOnHand: number;
  qtyReserved: number;
  qtyAvailable: number;
  isLowStock: boolean;
}

interface StockReportPayload {
  rows: StockReportRow[];
  summary: {
    totalOnHand: number;
    totalAvailable: number;
    totalReserved: number;
    totalQuarantine: number;
    totalDamaged: number;
    totalStaged: number;
    lowStockSkuCount: number;
  };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

const STATUS_OPTIONS = [
  "AVAILABLE",
  "QUARANTINE",
  "DAMAGED",
  "STAGED",
  "IN_TRANSIT",
] as const;

export function StockReportClient({
  warehouses,
}: {
  warehouses: ReportWarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const toast = useToast();

  const [warehouseId, setWarehouseId] = useState("");
  const [status, setStatus] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<StockReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set("page", String(page));
        params.set("pageSize", "25");
        if (warehouseId) params.set("warehouseId", warehouseId);
        if (status) params.set("status", status);
        if (lowStockOnly) params.set("lowStockOnly", "true");
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

        const res = await fetch(`/api/v1/reports/stock?${params.toString()}`, {
          signal,
        });
        const json = await res.json();
        if (signal?.aborted) return;
        if (!res.ok) {
          setError(
            json.error?.message ?? json.message ?? messages.reports.stock.loadError,
          );
          return;
        }
        setData(json as StockReportPayload);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(messages.common.networkError);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [
      page,
      warehouseId,
      status,
      lowStockOnly,
      debouncedSearch,
      messages.reports.stock.loadError,
      messages.common.networkError,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchReport(controller.signal);
    return () => controller.abort();
  }, [fetchReport]);

  useEffect(() => {
    setPage(1);
  }, [warehouseId, status, lowStockOnly, debouncedSearch]);

  function handleExportCsv() {
    if (!data || data.rows.length === 0) return;
    downloadCsv(
      `stock-report-p${data.pagination.page}.csv`,
      [
        "SKU",
        "Product",
        "UOM",
        "Warehouse",
        "Location",
        "Status",
        "On Hand",
        "Reserved",
        "Available",
        "Min Stock",
        "Low Stock",
      ],
      data.rows.map((r) => [
        r.product.sku,
        r.product.name,
        r.product.baseUom,
        r.warehouse.code,
        r.location.code,
        r.status,
        r.qtyOnHand,
        r.qtyReserved,
        r.qtyAvailable,
        r.product.minStock,
        r.isLowStock ? "YES" : "NO",
      ]),
    );
    toast.success(messages.toasts.csvExported);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.reports.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.reports.subtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReportTabs active="stock" />
        <div className="flex items-center gap-2 print:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data || data.rows.length === 0}
            onClick={handleExportCsv}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {messages.reports.actions.exportCsv}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            {messages.reports.actions.print}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.reports.filters.searchStock}
            className="pl-9"
          />
        </div>
        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-48"
        >
          <option value="">{messages.reports.filters.allWarehouses}</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} — {w.name}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-44"
        >
          <option value="">{messages.reports.filters.allStatuses}</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => setLowStockOnly(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-border accent-primary"
          />
          {messages.reports.filters.lowStockOnly}
        </label>
      </div>

      {/* Summary KPIs */}
      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.stock.totalQuantity}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatNumberId(data.summary.totalOnHand)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.stock.totalAvailable}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatNumberId(data.summary.totalAvailable)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.stock.totalReserved}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatNumberId(data.summary.totalReserved)}
              </p>
            </CardContent>
          </Card>
          <Card
            className={
              data.summary.lowStockSkuCount > 0
                ? "border-amber-500/40 bg-amber-500/5"
                : undefined
            }
          >
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.stock.lowStockCount}
              </p>
              <p
                className={
                  data.summary.lowStockSkuCount > 0
                    ? "mt-1 text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400"
                    : "mt-1 text-2xl font-semibold tabular-nums"
                }
              >
                {formatNumberId(data.summary.lowStockSkuCount)}
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : !data || data.rows.length === 0 ? (
            <div className="p-4">
              <Alert variant="default">{messages.reports.stock.empty}</Alert>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">
                      {messages.reports.stock.colProduct}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.stock.colWarehouseLoc}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.stock.colStatus}
                    </th>
                    <th className="px-4 py-3 text-right">
                      {messages.reports.stock.colQty}
                    </th>
                    <th className="px-4 py-3 text-right">
                      {messages.reports.stock.colReserved}
                    </th>
                    <th className="px-4 py-3 text-right">
                      {messages.reports.stock.colAvailable}
                    </th>
                    <th className="px-4 py-3 text-right">
                      {messages.reports.stock.colMinStock}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.rows.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium">
                            {row.product.sku}
                          </span>
                          {row.isLowStock ? (
                            <Badge variant="destructive">
                              {messages.reports.stock.lowStockBadge}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {row.product.name} ({row.product.baseUom})
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-medium">
                          {row.warehouse.code} / {row.location.code}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {row.location.name}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            row.status === "AVAILABLE"
                              ? "default"
                              : row.status === "DAMAGED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {row.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatNumberId(row.qtyOnHand)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {formatNumberId(row.qtyReserved)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">
                        {formatNumberId(row.qtyAvailable)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {formatNumberId(row.product.minStock)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data && data.pagination.total > 0 ? (
        <div className="print:hidden">
          <Pagination
            page={data.pagination.page}
            pageSize={data.pagination.pageSize}
            total={data.pagination.total}
            totalPages={data.pagination.totalPages}
            onPageChange={setPage}
          />
        </div>
      ) : null}
    </div>
  );
}
