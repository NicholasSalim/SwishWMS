"use client";

import { useState } from "react";
import Link from "next/link";
import { InboundTabs } from "@/components/inbound/inbound-tabs";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { canAccessInboundTab } from "@/lib/navigation-access";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  DISCREPANCY_STATUS_VALUES,
  type DiscrepancyStatusValue,
  type DiscrepancyTypeValue,
} from "@/server/modules/inbound/receiving.schema";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface DiscrepancyRow {
  id: string;
  type: DiscrepancyTypeValue;
  status: DiscrepancyStatusValue;
  expectedQty: number;
  actualQty: number;
  actualProductName: string | null;
  description: string;
  warehouse: { id: string; code: string; name: string };
  receiving: { id: string; code: string; status: string };
  product: { id: string; sku: string; name: string; baseUom: string };
  reportedBy: { id: string; employeeCode: string; fullName: string };
  resolvedBy: { id: string; employeeCode: string; fullName: string } | null;
  createdAt: string;
}

export function DiscrepanciesClient({
  warehouses,
  currentUserId,
  canApprove,
}: {
  warehouses: WarehouseOption[];
  currentUserId: string;
  canApprove: boolean;
}) {
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();
  const canReadReceivings = canAccessInboundTab(permissions, "receiving");
  const confirm = useConfirm();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const { busyKey: pendingId, runFor } = useKeyedSubmitLock();

  const { rows, pagination, setPage, loading, error, reload } =
    usePaginatedList<DiscrepancyRow>({
      endpoint: "/api/v1/discrepancies",
      dataKey: "discrepancies",
      filters: {
        search: debouncedSearch,
        warehouseId: warehouseFilter,
        status: statusFilter,
      },
      fallbackError: messages.inbound.discLoadError,
      networkError: messages.common.networkError,
    });

  async function resolve(id: string, decision: "APPROVED" | "REJECTED") {
    const actionLabel =
      decision === "APPROVED"
        ? messages.inbound.discApprove
        : messages.inbound.discReject;
    const ok = await confirm({
      title: actionLabel,
      description: `${actionLabel}?`,
      confirmLabel: actionLabel,
      destructive: decision === "REJECTED",
    });
    if (!ok) return;

    await runFor(id, async (idempotencyKey) => {
      try {
        const res = await fetch(`/api/v1/discrepancies/${id}/resolve`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({ decision }),
        });
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          toast.error(payload.error?.message ?? messages.inbound.discResolveError);
          return;
        }
        toast.success(messages.toasts.discrepancyResolved);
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
          {messages.inbound.discTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messages.inbound.discSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <InboundTabs active="discrepancies" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={messages.inbound.discSearchPlaceholder}
            aria-label={messages.inbound.discSearchPlaceholder}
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
          aria-label={messages.inbound.discFilterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{messages.inbound.poAllStatuses}</option>
          {DISCREPANCY_STATUS_VALUES.map((st) => (
            <option key={st} value={st}>
              {messages.inbound.discStatusLabels[st]}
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
                <th className="px-4 py-3">{messages.inbound.discColReceiving}</th>
                <th className="px-4 py-3">{messages.inventory.colProduct}</th>
                <th className="px-4 py-3">{messages.inbound.discColType}</th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.discColQty}
                </th>
                <th className="px-4 py-3">{messages.inbound.discColReporter}</th>
                {canApprove ? (
                  <th className="px-4 py-3 text-right">
                    {messages.inbound.delColActions}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-32" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-40" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-5 w-24" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Skeleton className="ml-auto h-4 w-16" />
                    </td>
                    <td className="px-4 py-3">
                      <Skeleton className="h-4 w-28" />
                    </td>
                    {canApprove ? (
                      <td className="px-4 py-3 text-right">
                        <Skeleton className="ml-auto h-7 w-24" />
                      </td>
                    ) : null}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canApprove ? 6 : 5}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {messages.inbound.discEmpty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const canAct =
                    canApprove &&
                    row.status === "OPEN" &&
                    row.receiving.status === "IN_PROGRESS" &&
                    row.reportedBy.id !== currentUserId;
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="px-4 py-3">
                        {canReadReceivings ? (
                          <Link
                            href={`/inbound/receiving/${row.receiving.id}`}
                            className="font-mono text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                          >
                            {row.receiving.code}
                          </Link>
                        ) : (
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {row.receiving.code}
                          </span>
                        )}
                        <div className="text-[11px] text-muted-foreground">
                          {formatDateTimeId(row.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {row.product.name}
                        </div>
                        {row.actualProductName ? (
                          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            {messages.inbound.discActualReceivedLabel}:{" "}
                            {row.actualProductName}
                          </div>
                        ) : null}
                        <div className="text-xs text-muted-foreground">
                          <span className="font-mono">{row.product.sku}</span> ·{" "}
                          {row.description}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="outline">
                            {messages.inbound.discTypeLabels[row.type]}
                          </Badge>
                          <Badge
                            variant={
                              row.status === "APPROVED"
                                ? "default"
                                : row.status === "REJECTED"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {messages.inbound.discStatusLabels[row.status]}
                          </Badge>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {formatNumberId(row.expectedQty)} →{" "}
                        {formatNumberId(row.actualQty)} {row.product.baseUom}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <div>{row.reportedBy.fullName}</div>
                        {row.resolvedBy ? (
                          <div className="text-[11px]">
                            ✓ {row.resolvedBy.fullName}
                          </div>
                        ) : null}
                      </td>
                      {canApprove ? (
                        <td className="px-4 py-3 text-right">
                          {canAct ? (
                            <div className="inline-flex gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                disabled={pendingId === row.id}
                                onClick={() => void resolve(row.id, "APPROVED")}
                              >
                                {messages.inbound.discApprove}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={pendingId === row.id}
                                onClick={() => void resolve(row.id, "REJECTED")}
                              >
                                {messages.inbound.discReject}
                              </Button>
                            </div>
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
