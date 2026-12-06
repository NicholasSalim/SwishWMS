"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Boxes } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumberId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  STOCK_STATUS_VALUES,
  type StockStatusValue,
} from "@/server/modules/inventory/inventory.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface BalanceRow {
  id: string;
  warehouse: { id: string; code: string; name: string };
  location: {
    id: string;
    code: string;
    name: string;
    level: string;
    type: string;
  };
  product: {
    id: string;
    sku: string;
    name: string;
    baseUom: string;
    minStock: number;
  };
  status: StockStatusValue;
  qtyOnHand: number;
  qtyReserved: number;
  qtyAvailable: number;
  updatedAt: string;
}

interface SummaryTotals {
  totalOnHand: number;
  totalReserved: number;
  totalAvailable: number;
  totalQuarantine: number;
  totalDamaged: number;
}

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 25;

function statusBadgeVariant(
  status: StockStatusValue,
): "default" | "destructive" | "secondary" | "outline" {
  switch (status) {
    case "AVAILABLE":
      return "default";
    case "QUARANTINE":
      return "secondary";
    case "DAMAGED":
      return "destructive";
    case "STAGED":
      return "outline";
    case "IN_TRANSIT":
      return "outline";
  }
}

export function InventoryBalancesClient({
  warehouses,
}: {
  warehouses: WarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [summary, setSummary] = useState<SummaryTotals>({
    totalOnHand: 0,
    totalReserved: 0,
    totalAvailable: 0,
    totalQuarantine: 0,
    totalDamaged: 0,
  });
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
    async (targetPage: number, signal?: AbortSignal) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(PAGE_SIZE),
        });
        if (debouncedSearch.trim()) {
          params.set("search", debouncedSearch.trim());
        }
        if (warehouseFilter) {
          params.set("warehouseId", warehouseFilter);
        }
        if (statusFilter) {
          params.set("status", statusFilter);
        }

        const res = await fetch(
          `/api/v1/inventory/balances?${params.toString()}`,
          { signal },
        );
        const payload = (await res.json()) as {
          balances?: BalanceRow[];
          summary?: SummaryTotals;
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          setError(
            payload.error?.message ?? messagesRef.current.inventory.loadBalancesError,
          );
          return;
        }

        setBalances(payload.balances ?? []);
        if (payload.summary) {
          setSummary(payload.summary);
        }
        if (payload.pagination) {
          setPagination(payload.pagination);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        setError(messagesRef.current.common.networkError);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [debouncedSearch, warehouseFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [page, loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {messages.inventory.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {messages.inventory.subtitle}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          <Link
            href="/inventory"
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-foreground"
          >
            <Boxes className="h-3.5 w-3.5" />
            {messages.inventory.tabBalances}
          </Link>
          <Link
            href="/inventory/movements"
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {messages.inventory.tabMovements}
          </Link>
        </div>
      </div>

      {/* Summary KPI cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            label: messages.inventory.summaryOnHand,
            value: summary.totalOnHand,
          },
          {
            label: messages.inventory.summaryAvailable,
            value: summary.totalAvailable,
          },
          {
            label: messages.inventory.summaryReserved,
            value: summary.totalReserved,
          },
          {
            label: messages.inventory.summaryQuarantine,
            value: summary.totalQuarantine,
          },
          {
            label: messages.inventory.summaryDamaged,
            value: summary.totalDamaged,
          },
        ].map((metric) => (
          <Card key={metric.label}>
            <CardHeader className="pb-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {metric.label}
              </span>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-7 w-20" />
              ) : (
                <p className="text-xl font-semibold tabular-nums">
                  {formatNumberId(metric.value)}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={messages.inventory.searchBalancesPlaceholder}
          className="sm:max-w-xs"
        />

        {warehouses.length > 1 ? (
          <select
            aria-label={messages.inventory.filterWarehouseAria}
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          aria-label={messages.inventory.filterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inventory.allStatuses}</option>
          {STOCK_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inventory.statusLabels[st]}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">{messages.inventory.colProduct}</th>
                <th className="px-4 py-3">
                  {messages.inventory.colWarehouseLocation}
                </th>
                <th className="px-4 py-3">{messages.inventory.colStatus}</th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colOnHand}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colReserved}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colAvailable}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1.5 h-4 w-44" />
                      <Skeleton className="h-3 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1.5 h-4 w-28" />
                      <Skeleton className="h-3 w-20" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-20" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-14" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-14" />
                    </td>
                  </tr>
                ))
              ) : balances.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inventory.emptyBalances}
                  </td>
                </tr>
              ) : (
                balances.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {row.product.name}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {row.product.sku} · {row.product.baseUom}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-medium text-foreground">
                        {row.warehouse.code} / {row.location.code}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {row.location.name}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {messages.inventory.statusLabels[row.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatNumberId(row.qtyOnHand)}{" "}
                      <span className="text-xs text-muted-foreground">
                        {row.product.baseUom}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                      {formatNumberId(row.qtyReserved)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">
                      {formatNumberId(row.qtyAvailable)}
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
