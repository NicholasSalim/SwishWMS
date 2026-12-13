"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useKeyedSubmitLock } from "@/hooks/use-submit-lock";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import {
  RowActionsMenu,
  type RowActionItem,
} from "@/components/ui/row-actions-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { formatTemplate } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  timezone: string;
  isActive: boolean;
  createdAt: string;
  locationsCount: number;
  usersCount: number;
}

export function WarehousesClient({ canManage }: { canManage: boolean }) {
  const { messages } = useAppPreferences();
  const toast = useToast();
  const confirm = useConfirm();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState("");
  const { busyKey: pendingId, runFor } = useKeyedSubmitLock();

  const { rows: warehouses, pagination, setPage, loading, error, reload } =
    usePaginatedList<WarehouseRow>({
      endpoint: "/api/v1/warehouses",
      dataKey: "warehouses",
      filters: {
        search: debouncedSearch,
        isActive: statusFilter,
      },
      fallbackError: messages.warehouses.loadError,
      networkError: messages.common.networkError,
      autoRefresh: false,
    });

  async function handleToggleActive(wh: WarehouseRow, nextActive: boolean) {
    const confirmText = formatTemplate(
      nextActive
        ? messages.warehouses.confirmActivate
        : messages.warehouses.confirmDeactivate,
      { name: wh.name, code: wh.code },
    );
    const ok = await confirm({
      description: confirmText,
      destructive: !nextActive,
    });
    if (!ok) {
      return;
    }

    await runFor(wh.id, async (idempotencyKey) => {
      try {
        const res = await fetch(`/api/v1/warehouses/${wh.id}/toggle-active`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({ isActive: nextActive }),
        });
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          toast.error(json.error?.message ?? messages.warehouses.toggleError);
          return;
        }
        if (json.message) toast.success(json.message);
        await reload();
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.warehouses.title}
        </h1>
        {canManage ? (
          <Link
            href="/warehouses/new"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            <span>{messages.warehouses.addWarehouse}</span>
          </Link>
        ) : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder={messages.warehouses.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <select
          aria-label={messages.warehouses.filterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.warehouses.allStatuses}</option>
          <option value="true">{messages.warehouses.statusActive}</option>
          <option value="false">{messages.warehouses.statusInactive}</option>
        </select>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-5 py-3.5 font-medium">
                  {messages.warehouses.colWarehouse}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.warehouses.colAddress}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.warehouses.colLocations}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.warehouses.colStaff}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.warehouses.colStatus}
                </th>
                <th className="relative px-5 py-3.5 text-right font-medium">
                  <span className="sr-only">
                    {messages.warehouses.colActions}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <tr key={`wh-skeleton-${index}`}>
                    <td className="px-5 py-3.5">
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-44" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-10" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-10" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end">
                        <Skeleton className="h-8 w-8 rounded-md" />
                      </div>
                    </td>
                  </tr>
                ))
              ) : warehouses.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-muted-foreground"
                  >
                    {messages.warehouses.empty}
                  </td>
                </tr>
              ) : (
                warehouses.map((wh) => {
                  const actionItems: RowActionItem[] = [
                    {
                      kind: "link",
                      label: messages.warehouses.actionLocations,
                      href: `/warehouses/${wh.id}/locations`,
                    },
                  ];
                  if (canManage) {
                    actionItems.push({
                      kind: "link",
                      label: messages.warehouses.actionEdit,
                      href: `/warehouses/${wh.id}/edit`,
                    });
                    if (wh.isActive) {
                      actionItems.push({
                        kind: "button",
                        label: messages.warehouses.actionDeactivate,
                        destructive: true,
                        onClick: () => handleToggleActive(wh, false),
                      });
                    } else {
                      actionItems.push({
                        kind: "button",
                        label: messages.warehouses.actionActivate,
                        onClick: () => handleToggleActive(wh, true),
                      });
                    }
                  }

                  return (
                    <tr
                      key={wh.id}
                      className="transition-colors hover:bg-accent/50"
                    >
                      <td className="px-5 py-3.5">
                        <Link
                          href={`/warehouses/${wh.id}/locations`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {wh.name}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">
                          {wh.code} · {wh.timezone}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground">
                        {wh.address ?? "—"}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs tabular-nums">
                        {wh.locationsCount}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs tabular-nums">
                        {wh.usersCount}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={wh.isActive ? "default" : "destructive"}>
                          {wh.isActive
                            ? messages.warehouses.statusActive
                            : messages.warehouses.statusInactive}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <RowActionsMenu
                          ariaLabel={`${messages.warehouses.colActions}: ${wh.name}`}
                          items={actionItems}
                          disabled={pendingId === wh.id}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Pagination
        page={pagination.page}
        pageSize={pagination.pageSize}
        total={pagination.total}
        totalPages={pagination.totalPages}
        loading={loading}
        onPageChange={setPage}
      />
    </div>
  );
}
