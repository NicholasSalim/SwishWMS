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

interface UserActivityRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: { id: string; employeeCode: string; fullName: string } | null;
  warehouse: { id: string; code: string; name: string } | null;
  createdAt: string;
}

interface UserActivityPayload {
  rows: UserActivityRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export function UserActivityReportClient({
  warehouses,
}: {
  warehouses: ReportWarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const toast = useToast();

  const [warehouseId, setWarehouseId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<UserActivityPayload | null>(null);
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
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

      const res = await fetch(
        `/api/v1/reports/user-activity?${params.toString()}`,
        { signal },
      );
      const json = await res.json();
      if (signal?.aborted) return;
      if (!res.ok) {
        setError(
          json.error?.message ??
            json.message ??
            messages.reports.userActivity.loadError,
        );
        return;
      }
      setData(json as UserActivityPayload);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(messages.common.networkError);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [
    page,
    warehouseId,
    dateFrom,
    dateTo,
    debouncedSearch,
    messages.reports.userActivity.loadError,
    messages.common.networkError,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchReport(controller.signal);
    return () => controller.abort();
  }, [fetchReport]);

  useEffect(() => {
    setPage(1);
  }, [warehouseId, dateFrom, dateTo, debouncedSearch]);

  function handleExportCsv() {
    if (!data || data.rows.length === 0) return;
    downloadCsv(
      `user-activity-p${data.pagination.page}.csv`,
      ["Timestamp (WIB)", "Employee", "Code", "Action", "Entity", "Warehouse"],
      data.rows.map((r) => [
        formatDateTimeId(r.createdAt),
        r.actor?.fullName ?? "-",
        r.actor?.employeeCode ?? "-",
        r.action,
        r.entityType,
        r.warehouse?.code ?? "-",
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
        <ReportTabs active="user-activity" />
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
            placeholder={messages.reports.filters.searchActivity}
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

      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">
                {messages.reports.userActivity.totalEvents}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatNumberId(data.pagination.total)}
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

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
                {messages.reports.userActivity.empty}
              </Alert>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">
                      {messages.reports.userActivity.colTime}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.userActivity.colActor}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.userActivity.colAction}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.userActivity.colEntity}
                    </th>
                    <th className="px-4 py-3">
                      {messages.reports.userActivity.colWarehouse}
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
                        {row.actor ? (
                          <div>
                            <p className="text-xs font-medium">
                              {row.actor.fullName}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {row.actor.employeeCode}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary">{row.action}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {row.entityType}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {row.warehouse?.code ?? "-"}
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
