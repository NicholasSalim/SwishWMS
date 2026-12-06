"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Boxes } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  MOVEMENT_TYPE_VALUES,
  STOCK_STATUS_VALUES,
  type MovementTypeValue,
  type StockStatusValue,
} from "@/server/modules/inventory/inventory.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface MovementRow {
  id: string;
  warehouse: { id: string; code: string; name: string };
  location: { id: string; code: string; name: string; type: string };
  product: { id: string; sku: string; name: string; baseUom: string };
  movementType: MovementTypeValue;
  status: StockStatusValue;
  qtyDelta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  referenceCode: string | null;
  reason: string | null;
  actor: { id: string; employeeCode: string; fullName: string } | null;
  createdAt: string;
}

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 25;

export function InventoryMovementsClient({
  warehouses,
}: {
  warehouses: WarehouseOption[];
}) {
  const { messages } = useAppPreferences();
  const [movements, setMovements] = useState<MovementRow[]>([]);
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
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const requestSeqRef = useRef(0);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, warehouseFilter, typeFilter, statusFilter]);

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
        if (typeFilter) {
          params.set("movementType", typeFilter);
        }
        if (statusFilter) {
          params.set("status", statusFilter);
        }

        const res = await fetch(
          `/api/v1/inventory/movements?${params.toString()}`,
          { signal },
        );
        const payload = (await res.json()) as {
          movements?: MovementRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          setError(
            payload.error?.message ??
              messagesRef.current.inventory.loadMovementsError,
          );
          return;
        }

        setMovements(payload.movements ?? []);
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
    [debouncedSearch, warehouseFilter, typeFilter, statusFilter],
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
            {messages.inventory.movementsTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            {messages.inventory.movementsSubtitle}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          <Link
            href="/inventory"
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <Boxes className="h-3.5 w-3.5" />
            {messages.inventory.tabBalances}
          </Link>
          <Link
            href="/inventory/movements"
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-foreground"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {messages.inventory.tabMovements}
          </Link>
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={messages.inventory.searchMovementsPlaceholder}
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
          aria-label={messages.inventory.filterMovementTypeAria}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inventory.allMovementTypes}</option>
          {MOVEMENT_TYPE_VALUES.map((mt) => (
            <option key={mt} value={mt}>
              {messages.inventory.movementTypeLabels[mt]}
            </option>
          ))}
        </select>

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
                <th className="px-4 py-3">{messages.inventory.colTime}</th>
                <th className="px-4 py-3">{messages.inventory.colType}</th>
                <th className="px-4 py-3">{messages.inventory.colProduct}</th>
                <th className="px-4 py-3">
                  {messages.inventory.colWarehouseLocation}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colQtyDelta}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inventory.colBalanceAfter}
                </th>
                <th className="px-4 py-3">{messages.inventory.colReference}</th>
                <th className="px-4 py-3">{messages.inventory.colActor}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-24" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1 h-4 w-36" />
                      <Skeleton className="h-3 w-20" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-20" />
                    </td>
                  </tr>
                ))
              ) : movements.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inventory.emptyMovements}
                  </td>
                </tr>
              ) : (
                movements.map((row) => {
                  const isPositive = row.qtyDelta > 0;
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {formatDateTimeId(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">
                          {messages.inventory.movementTypeLabels[row.movementType]}
                        </Badge>
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {messages.inventory.statusLabels[row.status]}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {row.product.name}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {row.product.sku}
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
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-medium tabular-nums">
                        <span
                          className={
                            isPositive ? "text-emerald-500" : "text-destructive"
                          }
                        >
                          {isPositive ? "+" : ""}
                          {formatNumberId(row.qtyDelta)}
                        </span>{" "}
                        <span className="text-xs text-muted-foreground">
                          {row.product.baseUom}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                        {formatNumberId(row.balanceAfter)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-foreground">
                          {row.referenceCode ?? row.referenceId}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {row.referenceType}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.actor
                          ? `${row.actor.fullName} (${row.actor.employeeCode})`
                          : messages.inventory.systemActor}
                      </td>
                    </tr>
                  );
                })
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
