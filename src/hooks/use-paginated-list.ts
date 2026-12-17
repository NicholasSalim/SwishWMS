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
  const abortControllerRef = useRef<AbortController | null>(null);
  const authStoppedRef = useRef(false);
  const rateLimitUntilRef = useRef(0);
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
    async (targetPage: number, silent = false) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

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
          signal: controller.signal,
        });
        const payload = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        > & {
          pagination?: PaginationMeta;
          error?: { message?: string };
        };
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        if (res.status === 401) {
          authStoppedRef.current = true;
          setRows([]);
          if (typeof window !== "undefined") {
            window.location.assign("/login");
          }
          return;
        }
        if (res.status === 403) {
          setRows([]);
          setError(payload.error?.message ?? fallbackErrorRef.current);
          return;
        }
        if (res.status === 429) {
          const retryAfterSec = Number(res.headers.get("Retry-After"));
          const backoffMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(Math.max(retryAfterSec * 1000, 10_000), 120_000)
              : 30_000;
          rateLimitUntilRef.current = Date.now() + backoffMs;
          if (!silent) {
            setError(payload.error?.message ?? fallbackErrorRef.current);
          }
          return;
        }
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
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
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
    void load(page, false);
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [page, filterKey, load]);

  const reload = useCallback(
    (silent = false) => load(page, silent),
    [load, page],
  );

  useAutoRefresh(
    () => {
      if (authStoppedRef.current || Date.now() < rateLimitUntilRef.current) {
        return;
      }
      return load(page, true);
    },
    { enabled: autoRefresh },
  );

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
