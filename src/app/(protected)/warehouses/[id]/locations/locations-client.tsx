"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { createCode128SvgElement } from "@/components/barcode/barcode-svg";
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
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  LOCATION_LEVELS,
  LOCATION_TYPES,
  type LocationLevelValue,
  type LocationTypeValue,
} from "@/server/modules/warehouses/warehouse.schema";

interface WarehouseSummary {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

interface LocationRow {
  id: string;
  warehouseId: string;
  parentId: string | null;
  code: string;
  name: string;
  level: LocationLevelValue;
  type: LocationTypeValue;
  isActive: boolean;
  parent: {
    id: string;
    code: string;
    name: string;
    level: LocationLevelValue;
  } | null;
  childrenCount: number;
}

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 25;

function formatTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

export function LocationsClient({
  warehouseId,
  canManage,
  canPrint,
}: {
  warehouseId: string;
  canManage: boolean;
  canPrint: boolean;
}) {
  const { messages } = useAppPreferences();
  const toast = useToast();
  const confirm = useConfirm();
  const [warehouse, setWarehouse] = useState<WarehouseSummary | null>(null);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [levelFilter, setLevelFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const { busyKey: pendingId, runFor } = useKeyedSubmitLock();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const requestSeqRef = useRef(0);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, levelFilter, typeFilter, statusFilter]);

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
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (levelFilter) params.set("level", levelFilter);
        if (typeFilter) params.set("type", typeFilter);
        if (statusFilter) params.set("isActive", statusFilter);

        const res = await fetch(
          `/api/v1/warehouses/${warehouseId}/locations?${params.toString()}`,
          { signal },
        );
        const json = (await res.json()) as {
          warehouse?: WarehouseSummary;
          locations?: LocationRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          setError(
            json.error?.message ?? messagesRef.current.locations.loadError,
          );
          return;
        }

        if (json.warehouse) setWarehouse(json.warehouse);
        setLocations(json.locations ?? []);
        if (json.pagination) setPagination(json.pagination);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        setError(messagesRef.current.common.networkError);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [warehouseId, debouncedSearch, levelFilter, typeFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [loadData, page]);

  function handlePrintLocationLabel(loc: LocationRow) {
    const printWin = window.open("", "_blank", "width=420,height=300");
    if (!printWin) return;

    const doc = printWin.document;
    doc.title = loc.code;

    const style = doc.createElement("style");
    style.textContent = [
      "body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 16px; color: #000; }",
      ".label { border: 1px solid #000; padding: 12px; width: 320px; text-align: center; }",
      ".meta { font-family: monospace; font-size: 12px; margin-bottom: 4px; }",
      ".name { font-size: 14px; font-weight: 600; margin-bottom: 8px; }",
      ".code { font-family: monospace; font-size: 14px; font-weight: 600; margin-top: 6px; letter-spacing: 0.05em; }",
      "svg { max-width: 100%; height: 56px; }",
    ].join("\n");
    doc.head.appendChild(style);

    const container = doc.createElement("div");
    container.className = "label";

    const metaEl = doc.createElement("div");
    metaEl.className = "meta";
    const whPrefix = warehouse ? `${warehouse.code} · ` : "";
    metaEl.textContent = `${whPrefix}${messages.locations.typeLabels[loc.type]} (${messages.locations.levelLabels[loc.level]})`;
    container.appendChild(metaEl);

    const nameEl = doc.createElement("div");
    nameEl.className = "name";
    nameEl.textContent = loc.name;
    container.appendChild(nameEl);

    container.appendChild(createCode128SvgElement(doc, loc.code, 56));

    const codeEl = doc.createElement("div");
    codeEl.className = "code";
    codeEl.textContent = loc.code;
    container.appendChild(codeEl);

    doc.body.appendChild(container);
    printWin.focus();
    printWin.print();
  }

  async function handleToggleActive(loc: LocationRow, nextActive: boolean) {
    const confirmText = formatTemplate(
      nextActive
        ? messages.locations.confirmActivate
        : messages.locations.confirmDeactivate,
      { name: loc.name, code: loc.code },
    );
    const ok = await confirm({
      description: confirmText,
      destructive: !nextActive,
    });
    if (!ok) {
      return;
    }

    await runFor(loc.id, async (idempotencyKey) => {
      setNotice(null);
      try {
        const res = await fetch(
          `/api/v1/warehouses/${warehouseId}/locations/${loc.id}/toggle-active`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({ isActive: nextActive }),
          },
        );
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          toast.error(json.error?.message ?? messages.locations.toggleError);
          return;
        }
        setNotice(json.message ?? "");
        await loadData(page);
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Link
            href="/warehouses"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{messages.warehouses.backToWarehouses}</span>
          </Link>
          <h1 className="text-xl font-semibold tracking-tight">
            {messages.locations.title}
            {warehouse ? ` — ${warehouse.name} (${warehouse.code})` : ""}
          </h1>
        </div>
        {canManage ? (
          <Link
            href={`/warehouses/${warehouseId}/locations/new`}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            <span>{messages.locations.addLocation}</span>
          </Link>
        ) : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Input
          placeholder={messages.locations.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-xs"
        />
        <select
          aria-label={messages.locations.filterLevelAria}
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.locations.allLevels}</option>
          {LOCATION_LEVELS.map((lvl) => (
            <option key={lvl} value={lvl}>
              {messages.locations.levelLabels[lvl]}
            </option>
          ))}
        </select>
        <select
          aria-label={messages.locations.filterTypeAria}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.locations.allTypes}</option>
          {LOCATION_TYPES.map((tp) => (
            <option key={tp} value={tp}>
              {messages.locations.typeLabels[tp]}
            </option>
          ))}
        </select>
        <select
          aria-label={messages.locations.filterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.locations.allStatuses}</option>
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
                  {messages.locations.colLocation}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.locations.colLevel}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.locations.colType}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.locations.colParent}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.locations.colStatus}
                </th>
                <th className="px-5 py-3.5 text-right font-medium">
                  <span className="sr-only">
                    {messages.locations.colActions}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={`loc-skeleton-${index}`}>
                    <td className="px-5 py-3.5">
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-14 rounded-full" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end">
                        <Skeleton className="h-8 w-8 rounded-md" />
                      </div>
                    </td>
                  </tr>
                ))
              ) : locations.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-muted-foreground"
                  >
                    {messages.locations.empty}
                  </td>
                </tr>
              ) : (
                locations.map((loc) => {
                  const isPrintableLocation =
                    loc.level === "BIN" ||
                    loc.level === "SHELF" ||
                    loc.type !== "STORAGE";
                  const actionItems: RowActionItem[] = [];
                  if (canPrint && isPrintableLocation) {
                    actionItems.push({
                      kind: "button",
                      label: messages.locations.actionPrintLabel,
                      onClick: () => handlePrintLocationLabel(loc),
                    });
                  }
                  if (canManage) {
                    actionItems.push({
                      kind: "link",
                      label: messages.locations.actionEdit,
                      href: `/warehouses/${warehouseId}/locations/${loc.id}/edit`,
                    });
                    if (loc.isActive) {
                      actionItems.push({
                        kind: "button",
                        label: messages.locations.actionDeactivate,
                        destructive: true,
                        onClick: () => handleToggleActive(loc, false),
                      });
                    } else {
                      actionItems.push({
                        kind: "button",
                        label: messages.locations.actionActivate,
                        onClick: () => handleToggleActive(loc, true),
                      });
                    }
                  }

                  return (
                    <tr
                      key={loc.id}
                      className="transition-colors hover:bg-accent/50"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-medium">{loc.name}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {loc.code}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant="secondary">
                          {messages.locations.levelLabels[loc.level]}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant="outline">
                          {messages.locations.typeLabels[loc.type]}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">
                        {loc.parent ? `${loc.parent.code}` : "—"}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={loc.isActive ? "default" : "destructive"}
                        >
                          {loc.isActive
                            ? messages.warehouses.statusActive
                            : messages.warehouses.statusInactive}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <RowActionsMenu
                          ariaLabel={`${messages.locations.colActions}: ${loc.code}`}
                          items={actionItems}
                          disabled={pendingId === loc.id}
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
