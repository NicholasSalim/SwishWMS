"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface UsePaginatedListOptions<TRow> {
  endpoint: string;
  dataKey?: string;
  extractRows?: (payload: Record<string, unknown>) => TRow[];
  filters?: Record<string, string | undefined>;
  pageSize?: number;
  fallbackError: string;
  networkError: string;
  autoRefresh?: boolean;
  onSuccess?: (payload: Record<string, unknown>) => void;
}

export function usePaginatedList<TRow>({
  endpoint,
  dataKey,
  extractRows,
  filters,
  pageSize = 25,
  fallbackError,
  networkError,
  autoRefresh = true,
  onSuccess,
}: UsePaginatedListOptions<TRow>) {
  const [rows, setRows] = useState<TRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const fallbackErrorRef = useRef(fallbackError);
  fallbackErrorRef.current = fallbackError;
  const networkErrorRef = useRef(networkError);
  networkErrorRef.current = networkError;
  const extractRowsRef = useRef(extractRows);
  extractRowsRef.current = extractRows;
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const filterParams = new URLSearchParams();
  if (filters) {
    for (const [k, v] of Object.entries(filters)) {
      const trimmed = v?.trim();
      if (trimmed) filterParams.set(k, trimmed);
    }
  }
  const filterKey = filterParams.toString();

  const prevFilterKeyRef = useRef(filterKey);

  const load = useCallback(
    async (targetPage: number, signal?: AbortSignal, silent = false) => {
      const seq = ++requestSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const params = new URLSearchParams(filterKey);
        params.set("page", String(targetPage));
        params.set("pageSize", String(pageSize));
        const res = await fetch(`${endpoint}?${params.toString()}`, {
          cache: "no-store",
          signal,
        });
        const payload = (await res.json()) as Record<string, unknown> & {
          pagination?: PaginationMeta;
          error?: { message?: string };
        };
        if (signal?.aborted || seq !== requestSeqRef.current) return;
        if (!res.ok) {
          if (!silent) {
            setError(payload.error?.message ?? fallbackErrorRef.current);
          }
          return;
        }
        const nextRows = extractRowsRef.current
          ? extractRowsRef.current(payload)
          : ((dataKey ? payload[dataKey] : []) as TRow[] | undefined) ?? [];
        setRows(nextRows);
        onSuccessRef.current?.(payload);
        if (payload.pagination) {
          setPagination(payload.pagination);
        } else {
          setPagination({ page: targetPage, pageSize, total: 0, totalPages: 1 });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        if (!silent) setError(networkErrorRef.current);
      } finally {
        if (!silent && !signal?.aborted && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [endpoint, dataKey, filterKey, pageSize],
  );

  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const controller = new AbortController();
    void load(page, controller.signal);
    return () => controller.abort();
  }, [page, filterKey, load]);

  const reload = useCallback(
    (silent = false) => load(page, undefined, silent),
    [load, page],
  );

  useAutoRefresh(() => {
    if (autoRefresh) return load(page, undefined, true);
  });

  return {
    rows,
    pagination,
    page,
    setPage,
    loading,
    error,
    setError,
    reload,
  };
}
