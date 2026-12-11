"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { ReportTabs } from "@/components/reports/report-tabs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { downloadCsv } from "@/lib/csv";
import { formatNumberId } from "@/lib/format";
import type { ReportWarehouseOption } from "../_helpers";

interface PerformanceReportPayload {
  inbound: {
    totalPos: number;
    receivedPos: number;
    confirmedGrns: number;
    completedPutaways: number;
    pendingPutaways: number;
    totalReceivedUnits: number;
  };
  outbound: {
    totalSos: number;
    fulfilledSos: number;
    totalDos: number;
    completedPicks: number;
    pendingPicks: number;
    dispatchedShipments: number;
    deliveredShipments: number;
    totalDispatchedUnits: number;
  };
}

export function PerformanceReportClient({
  warehouses,
}: {
  warehouses: ReportWarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const toast = useToast();

  const [warehouseId, setWarehouseId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [data, setData] = useState<PerformanceReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(
    async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (warehouseId) params.set("warehouseId", warehouseId);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(
        `/api/v1/reports/performance?${params.toString()}`,
        { signal },
      );
      const json = await res.json();
      if (signal?.aborted) return;
      if (!res.ok) {
        setError(
          json.error?.message ??
            json.message ??
            messages.reports.performance.loadError,
        );
        return;
      }
      setData(json as PerformanceReportPayload);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(messages.common.networkError);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [
    warehouseId,
    dateFrom,
    dateTo,
    messages.reports.performance.loadError,
    messages.common.networkError,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchReport(controller.signal);
    return () => controller.abort();
  }, [fetchReport]);

  function handleExportCsv() {
    if (!data) return;
    downloadCsv(
      "performance-report.csv",
      ["Category", "Metric", "Value"],
      [
        ["Inbound", "Total POs", data.inbound.totalPos],
        ["Inbound", "Received POs", data.inbound.receivedPos],
        ["Inbound", "Confirmed GRNs", data.inbound.confirmedGrns],
        ["Inbound", "Completed Putaways", data.inbound.completedPutaways],
        ["Inbound", "Pending Putaways", data.inbound.pendingPutaways],
        ["Inbound", "Total Received Units", data.inbound.totalReceivedUnits],
        ["Outbound", "Total SOs", data.outbound.totalSos],
        ["Outbound", "Fulfilled SOs", data.outbound.fulfilledSos],
        ["Outbound", "Total DOs", data.outbound.totalDos],
        ["Outbound", "Completed Picks", data.outbound.completedPicks],
        ["Outbound", "Pending Picks", data.outbound.pendingPicks],
        ["Outbound", "Dispatched Shipments", data.outbound.dispatchedShipments],
        ["Outbound", "Delivered Shipments (POD)", data.outbound.deliveredShipments],
        ["Outbound", "Total Dispatched Units", data.outbound.totalDispatchedUnits],
      ],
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
        <ReportTabs active="performance" />
        <div className="flex items-center gap-2 print:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data}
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

      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-lg" />
          ))}
        </div>
      ) : data ? (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
              {messages.reports.performance.inboundSection}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.poApproved}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.inbound.receivedPos)}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      / {formatNumberId(data.inbound.totalPos)}
                    </span>
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.grnConfirmed}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.inbound.confirmedGrns)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.unitsReceived}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatNumberId(data.inbound.totalReceivedUnits)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.putawayCompleted}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.inbound.completedPutaways)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.dashboard.pendingTaskLabels.pendingPutaways}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.inbound.pendingPutaways)}
                  </p>
                </CardContent>
              </Card>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
              {messages.reports.performance.outboundSection}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.soApproved}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.outbound.fulfilledSos)}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      / {formatNumberId(data.outbound.totalSos)}
                    </span>
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.picksCompleted}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.outbound.completedPicks)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.dashboard.pendingTaskLabels.pendingPicks}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.outbound.pendingPicks)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.shipmentsDispatched}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.outbound.dispatchedShipments)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.podDelivered}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatNumberId(data.outbound.deliveredShipments)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">
                    {messages.reports.performance.unitsDispatched}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatNumberId(data.outbound.totalDispatchedUnits)}
                  </p>
                </CardContent>
              </Card>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
