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
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { ReportWarehouseOption } from "../_helpers";

interface MovementReportRow {
  id: string;
  warehouse: { id: string; code: string; name: string };
  location: { id: string; code: string; name: string };
  product: { id: string; sku: string; name: string; baseUom: string };
  movementType: string;
  status: string;
  qtyDelta: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceCode: string | null;
  reason: string | null;
  actor: { id: string; employeeCode: string; fullName: string } | null;
  createdAt: string;
}

interface MovementReportPayload {
  rows: MovementReportRow[];
  summary: {
    totalMovements: number;
    totalInboundQty: number;
    totalOutboundQty: number;
  };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

const MOVEMENT_TYPES = [
  "INBOUND_RECEIPT",
  "PUTAWAY",
  "TRANSFER",
  "PICK_STAGE",
  "OUTBOUND_DISPATCH",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "RETURN_RECEIPT",
  "STATUS_CHANGE",
  "REVERSAL",
] as const;

export function MovementsReportClient({
  warehouses,
}: {
  warehouses: ReportWarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const toast = useToast();

  const [warehouseId, setWarehouseId] = useState("");
  const [movementType, setMovementType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<MovementReportPayload | null>(null);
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
        if (movementType) params.set("movementType", movementType);
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

        const res = await fetch(
          `/api/v1/reports/movements?${params.toString()}`,
          { signal },
        );
        const json = await res.json();
        if (signal?.aborted) return;
        if (!res.ok) {
          setError(
            json.error?.message ??
              json.message ??
              messages.reports.movements.loadError,
          );
          return;
        }
        setData(json as MovementReportPayload);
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
      movementType,
      dateFrom,
      dateTo,
      debouncedSearch,
      messages.reports.movements.loadError,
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
  }, [warehouseId, movementType, dateFrom, dateTo, debouncedSearch]);

  function handleExportCsv() {
    if (!data || data.rows.length === 0) return;
    downloadCsv(
      `movement-history-p${data.pagination.page}.csv`,
      [
        "Timestamp (WIB)",
        "Type",
        "SKU",
        "Product",
        "Warehouse",
        "Location",
        "Status",
        "Qty Delta",
        "Balance After",
        "Reference",
        "Actor",
      ],
      data.rows.map((r) => [
        formatDateTimeId(r.createdAt),
        r.movementType,
        r.product.sku,
        r.product.name,
        r.warehouse.code,
        r.location.code,
        r.status,
        r.qtyDelta,
        r.balanceAfter,
        r.referenceCode ?? "",
        r.actor ? `${r.actor.fullName} (${r.actor.employeeCode})` : "",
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
        <ReportTabs active="movements" />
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
            placeholder={messages.reports.filters.searchMovements}
            className="pl-9"
          />
        </div>
        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-44"
        >
          <option value="">{messages.reports.filters.allWarehouses}</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} — {w.name}
            </option>
          ))}
        </select>
        <select
          value={movementType}
          onChange={(e) => setMovementType(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-48"
        >
          <option value="">{messages.reports.filters.allTypes}</option>
          {MOVEMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label={messages.reports.filters.dateFrom}
          className="w-full sm:w-40"
        />
        <Input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label={messages.reports.filters.dateTo}
          className="w-full sm:w-40"
        />
      </div>

      {/* Summary KPIs */}
      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.movements.totalRecords}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatNumberId(data.summary.totalMovements)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.movements.inboundQty}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                +{formatNumberId(data.summary.totalInboundQty)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.movements.outboundQty}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                -{formatNumberId(data.summary.totalOutboundQty)}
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
              <Alert variant="default">
                {messages.reports.movements.empty}
              </Alert>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">
                      {messages.reports.movements.colTime}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.movements.colType}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.movements.colProduct}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.movements.colLocation}
                    </th>
                    <th className="px-4 py-3 text-right">
                      {messages.reports.movements.colQtyDelta}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.movements.colReference}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.movements.colActor}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.rows.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/30">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {formatDateTimeId(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary">{row.movementType}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-medium">
                          {row.product.sku}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {row.product.name}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {row.warehouse.code} / {row.location.code}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-medium tabular-nums ${
                          row.qtyDelta >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {row.qtyDelta >= 0 ? "+" : ""}
                        {formatNumberId(row.qtyDelta)} {row.product.baseUom}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {row.referenceCode ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {row.actor ? row.actor.fullName : "-"}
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
