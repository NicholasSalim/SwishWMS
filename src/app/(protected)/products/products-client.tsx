"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Tags } from "lucide-react";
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

interface CategoryOption {
  id: string;
  code: string;
  name: string;
}

interface ProductRow {
  id: string;
  sku: string;
  name: string;
  category: CategoryOption | null;
  baseUom: string;
  minStock: number;
  isActive: boolean;
  barcodesCount: number;
  uomConversionsCount: number;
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

export function ProductsClient({ canManage }: { canManage: boolean }) {
  const { messages } = useAppPreferences();
  const toast = useToast();
  const confirm = useConfirm();
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const { busyKey: pendingId, runFor } = useKeyedSubmitLock();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const requestSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/product-categories?pageSize=100")
      .then((res) => res.json())
      .then((json: { categories?: CategoryOption[] }) => {
        if (active) setCategories(json.categories ?? []);
      })
      .catch(() => {
        // Non-fatal filter options fetch
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, categoryFilter, statusFilter]);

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
        if (categoryFilter) params.set("categoryId", categoryFilter);
        if (statusFilter) params.set("isActive", statusFilter);

        const res = await fetch(`/api/v1/products?${params.toString()}`, {
          signal,
        });
        const json = (await res.json()) as {
          products?: ProductRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          setError(
            json.error?.message ?? messagesRef.current.products.loadError,
          );
          return;
        }

        setProducts(json.products ?? []);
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
    [debouncedSearch, categoryFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [loadData, page]);

  async function handleToggleActive(product: ProductRow, nextActive: boolean) {
    const confirmText = formatTemplate(
      nextActive
        ? messages.products.confirmActivate
        : messages.products.confirmDeactivate,
      { name: product.name, sku: product.sku },
    );
    const ok = await confirm({
      description: confirmText,
      destructive: !nextActive,
    });
    if (!ok) return;

    await runFor(product.id, async (idempotencyKey) => {
      setNotice(null);
      try {
        const res = await fetch(`/api/v1/products/${product.id}/toggle-active`, {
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
          toast.error(json.error?.message ?? messages.products.toggleError);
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.products.title}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/products/categories"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border bg-card px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Tags className="h-4 w-4 text-muted-foreground" />
            <span>{messages.products.manageCategories}</span>
          </Link>
          {canManage ? (
            <Link
              href="/products/new"
              className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              <span>{messages.products.addProduct}</span>
            </Link>
          ) : null}
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Input
          placeholder={messages.products.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <select
          aria-label={messages.products.filterCategoryAria}
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.products.allCategories}</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.code} — {cat.name}
            </option>
          ))}
        </select>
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
                  {messages.products.colProduct}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.products.colCategory}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.products.colBaseUom}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.products.colConversionsBarcodes}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.products.colStatus}
                </th>
                <th className="px-5 py-3.5 text-right font-medium">
                  <span className="sr-only">{messages.products.colActions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={`prod-skeleton-${index}`}>
                    <td className="px-5 py-3.5">
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-40" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-12 rounded-full" />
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
              ) : products.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-muted-foreground"
                  >
                    {messages.products.empty}
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const actionItems: RowActionItem[] = [
                    {
                      kind: "link",
                      label: messages.products.actionDetails,
                      href: `/products/${p.id}`,
                    },
                  ];
                  if (canManage) {
                    actionItems.push({
                      kind: "link",
                      label: messages.products.actionEdit,
                      href: `/products/${p.id}/edit`,
                    });
                    if (p.isActive) {
                      actionItems.push({
                        kind: "button",
                        label: messages.products.actionDeactivate,
                        destructive: true,
                        onClick: () => handleToggleActive(p, false),
                      });
                    } else {
                      actionItems.push({
                        kind: "button",
                        label: messages.products.actionActivate,
                        onClick: () => handleToggleActive(p, true),
                      });
                    }
                  }

                  return (
                    <tr
                      key={p.id}
                      className="transition-colors hover:bg-accent/50"
                    >
                      <td className="px-5 py-3.5">
                        <Link
                          href={`/products/${p.id}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {p.name}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">
                          {p.sku}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        {p.category ? (
                          <Badge variant="secondary">{p.category.code}</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant="outline" className="font-mono">
                          {p.baseUom}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground tabular-nums">
                        {p.uomConversionsCount} UoM · {p.barcodesCount} BC
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={p.isActive ? "default" : "destructive"}>
                          {p.isActive
                            ? messages.warehouses.statusActive
                            : messages.warehouses.statusInactive}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <RowActionsMenu
                          ariaLabel={`${messages.products.colActions}: ${p.sku}`}
                          items={actionItems}
                          disabled={pendingId === p.id}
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
