"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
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

interface CategoryRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  productsCount: number;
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

export function CategoriesClient({ canManage }: { canManage: boolean }) {
  const { messages } = useAppPreferences();
  const toast = useToast();
  const confirm = useConfirm();
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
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
  }, [debouncedSearch, statusFilter]);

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
        if (statusFilter) params.set("isActive", statusFilter);

        const res = await fetch(
          `/api/v1/product-categories?${params.toString()}`,
          { signal },
        );
        const json = (await res.json()) as {
          categories?: CategoryRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          setError(
            json.error?.message ?? messagesRef.current.categories.loadError,
          );
          return;
        }

        setCategories(json.categories ?? []);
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
    [debouncedSearch, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [loadData, page]);

  async function handleToggleActive(cat: CategoryRow, nextActive: boolean) {
    const confirmText = formatTemplate(
      nextActive
        ? messages.categories.confirmActivate
        : messages.categories.confirmDeactivate,
      { name: cat.name, code: cat.code },
    );
    const ok = await confirm({
      description: confirmText,
      destructive: !nextActive,
    });
    if (!ok) return;

    await runFor(cat.id, async (idempotencyKey) => {
      setNotice(null);
      try {
        const res = await fetch(
          `/api/v1/product-categories/${cat.id}/toggle-active`,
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
          toast.error(json.error?.message ?? messages.categories.toggleError);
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
            href="/products"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{messages.products.backToProducts}</span>
          </Link>
          <h1 className="text-xl font-semibold tracking-tight">
            {messages.categories.title}
          </h1>
        </div>
        {canManage ? (
          <Link
            href="/products/categories/new"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            <span>{messages.categories.addCategory}</span>
          </Link>
        ) : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder={messages.categories.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <select
          aria-label={messages.products.filterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.products.allStatuses}</option>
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
                  {messages.categories.colCategory}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.categories.colDescription}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.categories.colProducts}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.categories.colStatus}
                </th>
                <th className="px-5 py-3.5 text-right font-medium">
                  <span className="sr-only">
                    {messages.categories.colActions}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <tr key={`cat-skeleton-${index}`}>
                    <td className="px-5 py-3.5">
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-3 w-16" />
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-44" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-8" />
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
              ) : categories.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-muted-foreground"
                  >
                    {messages.categories.empty}
                  </td>
                </tr>
              ) : (
                categories.map((cat) => {
                  const actionItems: RowActionItem[] = [];
                  if (canManage) {
                    actionItems.push({
                      kind: "link",
                      label: messages.products.actionEdit,
                      href: `/products/categories/${cat.id}/edit`,
                    });
                    if (cat.isActive) {
                      actionItems.push({
                        kind: "button",
                        label: messages.products.actionDeactivate,
                        destructive: true,
                        onClick: () => handleToggleActive(cat, false),
                      });
                    } else {
                      actionItems.push({
                        kind: "button",
                        label: messages.products.actionActivate,
                        onClick: () => handleToggleActive(cat, true),
                      });
                    }
                  }

                  return (
                    <tr
                      key={cat.id}
                      className="transition-colors hover:bg-accent/50"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-medium">{cat.name}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {cat.code}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground">
                        {cat.description ?? "—"}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs tabular-nums">
                        {cat.productsCount}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={cat.isActive ? "default" : "destructive"}>
                          {cat.isActive
                            ? messages.warehouses.statusActive
                            : messages.warehouses.statusInactive}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <RowActionsMenu
                          ariaLabel={`${messages.categories.colActions}: ${cat.name}`}
                          items={actionItems}
                          disabled={pendingId === cat.id}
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
