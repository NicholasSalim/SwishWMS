"use client";

import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { ReportTabs } from "@/components/reports/report-tabs";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { downloadCsv } from "@/lib/csv";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import type { ReportWarehouseOption } from "../_helpers";
import { useReportQuery } from "../_use-report-query";

interface AdjustmentRow {
  id: string;
  code: string;
  status: string;
  reason: string;
  warehouse: { code: string; name: string };
  requestedBy: { employeeCode: string; fullName: string };
  approvedBy: { employeeCode: string; fullName: string } | null;
  itemCount: number;
  netDelta: number;
  createdAt: string;
}

interface DiscrepancyRow {
  id: string;
  type: string;
  status: string;
  warehouseCode: string;
  product: { sku: string; name: string; baseUom: string };
  expectedQty: number;
  actualQty: number;
  reportedBy: string;
  createdAt: string;
}

interface ExceptionsReportPayload {
  summary: {
    openDiscrepancies: number;
    quarantineQty: number;
    damagedQty: number;
    pendingAdjustments: number;
    postedAdjustments: number;
  };
  adjustments: AdjustmentRow[];
  discrepancies: DiscrepancyRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  discrepancyPagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export function ExceptionsReportClient({
  warehouses,
}: {
  warehouses: ReportWarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const toast = useToast();

  const [warehouseId, setWarehouseId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [discrepancyPage, setDiscrepancyPage] = useState(1);

  const { data, loading, error } = useReportQuery<ExceptionsReportPayload>({
    endpoint: "/api/v1/reports/exceptions",
    params: {
      page: String(page),
      pageSize: "25",
      discrepancyPage: String(discrepancyPage),
      discrepancyPageSize: "25",
      warehouseId,
      dateFrom,
      dateTo,
    },
    filterKey: `${warehouseId}|${dateFrom}|${dateTo}`,
    isFirstPage: page === 1 && discrepancyPage === 1,
    onResetPage: () => {
      setPage(1);
      setDiscrepancyPage(1);
    },
    fallbackError: messages.reports.exceptions.loadError,
    networkError: messages.common.networkError,
  });

  function handleExportCsv() {
    if (!data || data.adjustments.length === 0) return;
    downloadCsv(
      `exceptions-adjustments-p${data.pagination.page}.csv`,
      [
        "Adjustment No",
        "Warehouse",
        "Status",
        "Reason",
        "Items",
        "Net Delta",
        "Requested By",
        "Created (WIB)",
      ],
      data.adjustments.map((a) => [
        a.code,
        a.warehouse.code,
        a.status,
        a.reason,
        a.itemCount,
        a.netDelta,
        a.requestedBy.fullName,
        formatDateTimeId(a.createdAt),
      ]),
    );
    toast.success(messages.toasts.csvExported);
  }

  function handleExportDiscrepanciesCsv() {
    if (!data || data.discrepancies.length === 0) return;
    downloadCsv(
      `exceptions-discrepancies-p${data.discrepancyPagination.page}.csv`,
      [
        "Type",
        "Warehouse",
        "SKU",
        "Product",
        "Expected Qty",
        "Actual Qty",
        "UoM",
        "Status",
        "Reported By",
        "Created (WIB)",
      ],
      data.discrepancies.map((d) => [
        d.type,
        d.warehouseCode,
        d.product.sku,
        d.product.name,
        d.expectedQty,
        d.actualQty,
        d.product.baseUom,
        d.status,
        d.reportedBy,
        formatDateTimeId(d.createdAt),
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
        <ReportTabs active="exceptions" />
        <div className="flex items-center gap-2 print:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data || data.adjustments.length === 0}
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
        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-56"
        >
          <option value="">{messages.reports.filters.allWarehouses}</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} — {w.name}
            </option>
          ))}
        </select>
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label={messages.reports.filters.dateFrom}
          className="w-full sm:w-44"
        />
        <Input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label={messages.reports.filters.dateTo}
          className="w-full sm:w-44"
        />
      </div>

      {/* KPIs */}
      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.exceptions.damagedQty}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                {formatNumberId(data.summary.damagedQty)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.exceptions.quarantineQty}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                {formatNumberId(data.summary.quarantineQty)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.exceptions.openDiscrepancies}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatNumberId(data.summary.openDiscrepancies)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.exceptions.pendingAdjustments}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatNumberId(data.summary.pendingAdjustments)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.exceptions.postedAdjustments}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatNumberId(data.summary.postedAdjustments)}
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* Adjustments Table */}
      <Card>
        <CardHeader className="border-b border-border py-3">
          <h2 className="text-sm font-medium">
            {messages.reports.exceptions.adjustmentsTableTitle}
          </h2>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : !data || data.adjustments.length === 0 ? (
            <div className="p-4">
              <Alert variant="default">
                {messages.reports.exceptions.emptyAdjustments}
              </Alert>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colAdjCode}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colWarehouse}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colReason}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colStatus}
                    </th>
                    <th className="px-4 py-3 text-right">
                      {messages.reports.exceptions.colItems}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colCreatedAt}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.adjustments.map((adj) => (
                    <tr key={adj.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs font-medium">
                        {adj.code}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {adj.warehouse.code}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p>{adj.reason}</p>
                        <p className="text-muted-foreground">
                          {adj.requestedBy.fullName}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            adj.status === "POSTED"
                              ? "default"
                              : adj.status === "REJECTED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {messages.inventoryControl.adjStatusLabels[
                            adj.status as keyof typeof messages.inventoryControl.adjStatusLabels
                          ] ?? adj.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {adj.itemCount} ({adj.netDelta >= 0 ? "+" : ""}
                        {formatNumberId(adj.netDelta)})
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {formatDateTimeId(adj.createdAt)}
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

      {/* Recent Discrepancies */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b border-border py-3">
          <h2 className="text-sm font-medium">
            {messages.reports.exceptions.discrepanciesTableTitle}
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="print:hidden"
            disabled={!data || data.discrepancies.length === 0}
            onClick={handleExportDiscrepanciesCsv}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {messages.reports.actions.exportCsv}
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : !data || data.discrepancies.length === 0 ? (
            <div className="p-4">
              <Alert variant="default">
                {messages.reports.exceptions.emptyDiscrepancies}
              </Alert>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colDiscType}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colDiscProduct}
                    </th>
                    <th className="px-4 py-3 text-right">
                      {messages.reports.exceptions.colDiscQty}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colStatus}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.exceptions.colCreatedAt}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.discrepancies.map((d) => (
                    <tr key={d.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <Badge variant="outline">
                          {messages.inbound.discTypeLabels[
                            d.type as keyof typeof messages.inbound.discTypeLabels
                          ] ?? d.type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-medium">
                          {d.product.sku} · {d.warehouseCode}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {d.product.name} ({d.reportedBy})
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs">
                        {formatNumberId(d.actualQty)} /{" "}
                        {formatNumberId(d.expectedQty)} {d.product.baseUom}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            d.status === "APPROVED"
                              ? "default"
                              : d.status === "REJECTED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {messages.inbound.discStatusLabels[
                            d.status as keyof typeof messages.inbound.discStatusLabels
                          ] ?? d.status}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {formatDateTimeId(d.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data && data.discrepancyPagination.total > 0 ? (
        <div className="print:hidden">
          <Pagination
            page={data.discrepancyPagination.page}
            pageSize={data.discrepancyPagination.pageSize}
            total={data.discrepancyPagination.total}
            totalPages={data.discrepancyPagination.totalPages}
            onPageChange={setDiscrepancyPage}
          />
        </div>
      ) : null}
    </div>
  );
}
