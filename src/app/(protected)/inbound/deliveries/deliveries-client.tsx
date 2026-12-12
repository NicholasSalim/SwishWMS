"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { InboundTabs } from "@/components/inbound/inbound-tabs";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import {
  RowActionsMenu,
  type RowActionItem,
} from "@/components/ui/row-actions-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId } from "@/lib/format";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  DELIVERY_STATUS_VALUES,
  type InboundDeliveryStatusValue,
} from "@/server/modules/inbound/inbound.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface DeliveryRow {
  id: string;
  code: string;
  warehouse: { id: string; code: string; name: string };
  purchaseOrder: {
    id: string;
    code: string;
    status: string;
    supplier: { id: string; code: string; name: string };
  };
  supplierDeliveryNote: string | null;
  carrierName: string | null;
  vehicleNumber: string | null;
  status: InboundDeliveryStatusValue;
  arrivedAt: string | null;
  createdAt: string;
}

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 25;

function deliveryBadgeVariant(
  status: InboundDeliveryStatusValue,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "ARRIVED":
    case "COMPLETED":
      return "default";
    case "RECEIVING":
      return "secondary";
    case "CANCELLED":
      return "destructive";
    case "SCHEDULED":
      return "outline";
  }
}

export function DeliveriesClient({
  warehouses,
  canManage,
}: {
  warehouses: WarehouseOption[];
  canManage: boolean;
}) {
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const [rows, setRows] = useState<DeliveryRow[]>([]);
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
  const { busyKey: pendingId, runFor } = useKeyedSubmitLock();
  const [error, setError] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const requestSeqRef = useRef(0);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, warehouseFilter, statusFilter]);

  const loadData = useCallback(
    async (targetPage: number, signal?: AbortSignal, silent = false) => {
      const seq = ++requestSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(PAGE_SIZE),
        });
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (warehouseFilter) params.set("warehouseId", warehouseFilter);
        if (statusFilter) params.set("status", statusFilter);

        const res = await fetch(
          `/api/v1/inbound-deliveries?${params.toString()}`,
          { signal },
        );
        const payload = (await res.json()) as {
          deliveries?: DeliveryRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;
        if (!res.ok) {
          if (!silent) {
            setError(
              payload.error?.message ?? messagesRef.current.inbound.delLoadError,
            );
          }
          return;
        }

        setRows(payload.deliveries ?? []);
        if (payload.pagination) setPagination(payload.pagination);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        if (!silent) setError(messagesRef.current.common.networkError);
      } finally {
        if (!silent && seq === requestSeqRef.current) setLoading(false);
      }
    },
    [debouncedSearch, warehouseFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [page, loadData]);

  useAutoRefresh(() => loadData(page, undefined, true));

  async function updateStatus(
    row: DeliveryRow,
    nextStatus: "ARRIVED" | "CANCELLED",
  ) {
    if (nextStatus === "CANCELLED") {
      const ok = await confirm({
        title: messages.inbound.delCancel,
        description: messages.inbound.delConfirmCancel.replace(
          "{code}",
          row.code,
        ),
        confirmLabel: messages.inbound.delCancel,
        destructive: true,
      });
      if (!ok) return;
    }

    await runFor(row.id, async () => {
      try {
        const res = await fetch(`/api/v1/inbound-deliveries/${row.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          toast.error(payload.error?.message ?? messages.inbound.delUpdateError);
          return;
        }
        toast.success(messages.toasts.deliveryUpdated);
        await loadData(page);
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inbound.delTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inbound.delSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InboundTabs active="deliveries" />

        {canManage ? (
          <Link
            href="/inbound/deliveries/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {messages.inbound.delCreate}
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inbound.delSearchPlaceholder}
            aria-label={messages.inbound.delSearchPlaceholder}
          />
        </div>

        {warehouses.length > 1 ? (
          <select
            aria-label={messages.inventory.filterWarehouseAria}
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          aria-label={messages.inbound.delFilterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inbound.poAllStatuses}</option>
          {DELIVERY_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inbound.delStatusLabels[st]}
            </option>
          ))}
        </select>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">{messages.inbound.delColCode}</th>
                <th className="px-4 py-3">{messages.inbound.delColPo}</th>
                <th className="px-4 py-3">{messages.inbound.delColCarrier}</th>
                <th className="px-4 py-3">{messages.inbound.delColStatus}</th>
                <th className="px-4 py-3">
                  {messages.inbound.delColArrivedAt}
                </th>
                {canManage ? (
                  <th className="px-4 py-3 text-right">
                    {messages.inbound.delColActions}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-36" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="mb-1 h-4 w-32" />
                      <Skeleton className="h-3 w-28" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-32" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-20" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    {canManage ? (
                      <td className="px-4 py-3 text-right">
                        <Skeleton className="ml-auto h-7 w-7" />
                      </td>
                    ) : null}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage ? 6 : 5}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inbound.delEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const actions: RowActionItem[] = [];
                  if (row.status === "ARRIVED") {
                    actions.push({
                      kind: "link",
                      label: messages.inbound.delStartReceiving,
                      href: `/inbound/receiving/new?deliveryId=${row.id}`,
                    });
                  }
                  if (canManage && row.status === "SCHEDULED") {
                    actions.push({
                      kind: "button",
                      label: messages.inbound.delMarkArrived,
                      onClick: () => void updateStatus(row, "ARRIVED"),
                    });
                  }
                  if (
                    canManage &&
                    (row.status === "SCHEDULED" || row.status === "ARRIVED")
                  ) {
                    actions.push({
                      kind: "button",
                      label: messages.inbound.delCancel,
                      destructive: true,
                      onClick: () => void updateStatus(row, "CANCELLED"),
                    });
                  }

                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-foreground">
                          {row.code}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {row.warehouse.code}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/inbound/purchase-orders/${row.purchaseOrder.id}`}
                          className="font-mono text-xs font-medium text-foreground underline-offset-4 hover:underline"
                        >
                          {row.purchaseOrder.code}
                        </Link>
                        <div className="text-xs text-muted-foreground">
                          {row.purchaseOrder.supplier.name}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <div>{row.supplierDeliveryNote ?? "—"}</div>
                        {row.carrierName || row.vehicleNumber ? (
                          <div>
                            {[row.carrierName, row.vehicleNumber]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={deliveryBadgeVariant(row.status)}>
                          {messages.inbound.delStatusLabels[row.status]}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {row.arrivedAt ? formatDateTimeId(row.arrivedAt) : "—"}
                      </td>
                      {canManage ? (
                        <td className="px-4 py-3 text-right">
                          {actions.length > 0 ? (
                            <RowActionsMenu
                              ariaLabel={messages.inbound.delColActions}
                              disabled={pendingId === row.id}
                              items={actions}
                            />
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </td>
                      ) : null}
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
