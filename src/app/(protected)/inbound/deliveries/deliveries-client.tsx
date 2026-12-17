"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { InboundTabs } from "@/components/inbound/inbound-tabs";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { canAccessInboundTab } from "@/lib/navigation-access";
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
import { usePaginatedList } from "@/hooks/use-paginated-list";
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
  canExecuteReceiving,
}: {
  warehouses: WarehouseOption[];
  canManage: boolean;
  canExecuteReceiving: boolean;
}) {
  const showActionsColumn = canManage || canExecuteReceiving;
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();
  const canReadPo = canAccessInboundTab(permissions, "po");
  const confirm = useConfirm();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const { busyKey: pendingId, runFor } = useKeyedSubmitLock();

  const { rows, pagination, setPage, loading, error, reload } =
    usePaginatedList<DeliveryRow>({
      endpoint: "/api/v1/inbound-deliveries",
      dataKey: "deliveries",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inbound.delLoadError,
      networkError: messages.common.networkError,
    });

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
        await reload();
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
                {showActionsColumn ? (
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
                    {showActionsColumn ? (
                      <td className="px-4 py-3 text-right">
                        <Skeleton className="ml-auto h-7 w-7" />
                      </td>
                    ) : null}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={showActionsColumn ? 6 : 5}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inbound.delEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const actions: RowActionItem[] = [];
                  if (canExecuteReceiving && row.status === "ARRIVED") {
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
                    row.status === "COMPLETED" &&
                    row.purchaseOrder.status === "PARTIALLY_RECEIVED"
                  ) {
                    actions.push({
                      kind: "link",
                      label: messages.inbound.delRegisterNextDelivery,
                      href: `/inbound/deliveries/new?poId=${row.purchaseOrder.id}`,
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
                        {canReadPo ? (
                          <Link
                            href={`/inbound/purchase-orders/${row.purchaseOrder.id}`}
                            className="font-mono text-xs font-medium text-foreground underline-offset-4 hover:underline"
                          >
                            {row.purchaseOrder.code}
                          </Link>
                        ) : (
                          <span className="font-mono text-xs font-medium text-foreground">
                            {row.purchaseOrder.code}
                          </span>
                        )}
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
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant={deliveryBadgeVariant(row.status)}>
                            {messages.inbound.delStatusLabels[row.status]}
                          </Badge>
                          {row.status === "COMPLETED" &&
                          row.purchaseOrder.status === "PARTIALLY_RECEIVED" ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {messages.inbound.delPoPartialBadge}
                            </Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {row.arrivedAt ? formatDateTimeId(row.arrivedAt) : "—"}
                      </td>
                      {showActionsColumn ? (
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
