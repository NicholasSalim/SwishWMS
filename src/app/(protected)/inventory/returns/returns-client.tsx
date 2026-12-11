"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  RETURN_STATUS_VALUES,
  type ReturnStatusValue,
  type ReturnTypeValue,
} from "@/server/modules/inventory-control/inventory-control.schema";

interface ReturnRow {
  id: string;
  code: string;
  type: ReturnTypeValue;
  status: ReturnStatusValue;
  reason: string;
  warehouse: { id: string; code: string; name: string };
  salesOrder: { id: string; code: string } | null;
  customer: { name: string } | null;
  itemCount: number;
  createdAt: string;
}

const PAGE_SIZE = 25;

export function ReturnsClient({
  warehouses,
  canManage,
}: {
  warehouses: Array<{ id: string; code: string; name: string }>;
  canManage: boolean;
}) {
  const { messages } = useAppPreferences();
  const [rows, setRows] = useState<ReturnRow[]>([]);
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

  const loadData = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (warehouseFilter) params.set("warehouseId", warehouseFilter);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/v1/returns?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) {
        setError(data?.error?.message ?? messagesRef.current.inventoryControl.retLoadError);
        return;
      }
      setRows(data.returns ?? []);
      setPagination(
        data.pagination ?? { page, pageSize: PAGE_SIZE, total: 0, totalPages: 1 },
      );
    } catch {
      if (seq !== reqSeqRef.current) return;
      setError(messagesRef.current.common.networkError);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [page, debouncedSearch, warehouseFilter, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, warehouseFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventoryControl.retTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inventoryControl.retSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InventoryTabs active="returns" />

        {canManage ? (
          <Link
            href="/inventory/returns/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.inventoryControl.retNew}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inventoryControl.retSearchPlaceholder}
            aria-label={messages.inventoryControl.retSearchPlaceholder}
          />
        </div>

        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          aria-label={messages.inventory.filterWarehouseAria}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{messages.inventory.allWarehouses}</option>
          {warehouses.map((wh) => (
            <option key={wh.id} value={wh.id}>
              {wh.code} — {wh.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label={messages.inventoryControl.retColStatus}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{messages.inventory.allStatuses}</option>
          {RETURN_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inventoryControl.retStatusLabels[st]}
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
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.retColCode}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.retColType}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.retColWarehouse}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.retColStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-36" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-44" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-20 rounded-full" /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {messages.inventoryControl.retEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/inventory/returns/${row.id}`}
                        className="font-mono text-xs font-semibold hover:underline"
                      >
                        {row.code}
                      </Link>
                      <div className="text-xs text-muted-foreground">{row.reason}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">
                        {messages.inventoryControl.retTypeLabels[row.type]}
                      </div>
                      {row.salesOrder ? (
                        <div className="font-mono text-muted-foreground">
                          {row.salesOrder.code}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-mono font-medium">{row.warehouse.code}</span>{" "}
                      <span className="text-muted-foreground">{row.warehouse.name}</span>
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
                        {messages.inventoryControl.retStatusLabels[row.status]}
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
