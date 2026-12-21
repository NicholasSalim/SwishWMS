"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";

export function useReportQuery<TPayload>({
  endpoint,
  params,
  fallbackError,
  networkError,
  autoRefresh = true,
  filterKey,
  isFirstPage = true,
  onResetPage,
}: {
  endpoint: string;
  params: Record<string, string | undefined>;
  fallbackError: string;
  networkError: string;
  autoRefresh?: boolean;
  filterKey?: string;
  isFirstPage?: boolean;
  onResetPage?: () => void;
}) {
  const [data, setData] = useState<TPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const authStoppedRef = useRef(false);
  const rateLimitUntilRef = useRef(0);
  const prevFilterKeyRef = useRef(filterKey);
  const onResetPageRef = useRef(onResetPage);
  onResetPageRef.current = onResetPage;
  const fallbackRef = useRef(fallbackError);
  fallbackRef.current = fallbackError;
  const networkRef = useRef(networkError);
  networkRef.current = networkError;

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const trimmed = v?.trim();
    if (trimmed) qs.set(k, trimmed);
  }
  const queryKey = qs.toString();

  const load = useCallback(
    async (silent = false) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const seq = ++requestSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const url = queryKey ? `${endpoint}?${queryKey}` : endpoint;
        const res = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
          message?: string;
        };
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        if (res.status === 401) {
          authStoppedRef.current = true;
          setData(null);
          if (typeof window !== "undefined") {
            window.location.assign("/login");
          }
          return;
        }
        if (res.status === 403) {
          setData(null);
          setError(json.error?.message ?? json.message ?? fallbackRef.current);
          return;
        }
        if (res.status === 429) {
          const retryAfterSec = Number(res.headers.get("Retry-After"));
          const backoffMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(Math.max(retryAfterSec * 1000, 15_000), 120_000)
              : 30_000;
          rateLimitUntilRef.current = Date.now() + backoffMs;
          if (!silent) {
            setError(json.error?.message ?? json.message ?? fallbackRef.current);
          }
          return;
        }
        if (!res.ok) {
          if (!silent) {
            setError(json.error?.message ?? json.message ?? fallbackRef.current);
          }
          return;
        }
        setData(json as TPayload);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        if (!silent) setError(networkRef.current);
      } finally {
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [endpoint, queryKey],
  );

  useEffect(() => {
    if (filterKey !== undefined && prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      if (!isFirstPage && onResetPageRef.current) {
        onResetPageRef.current();
        return;
      }
    }
    void load(false);
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [load, filterKey, isFirstPage]);

  useAutoRefresh(
    () => {
      if (authStoppedRef.current || Date.now() < rateLimitUntilRef.current) {
        return;
      }
      return load(true);
    },
    { enabled: autoRefresh, minFocusGapMs: 20_000 },
  );

  return { data, loading, error };
}
