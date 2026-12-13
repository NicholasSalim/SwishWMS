"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";

export function useReportQuery<TPayload>({
  endpoint,
  params,
  fallbackError,
  networkError,
  autoRefresh = true,
}: {
  endpoint: string;
  params: Record<string, string | undefined>;
  fallbackError: string;
  networkError: string;
  autoRefresh?: boolean;
}) {
  const [data, setData] = useState<TPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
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
    async (signal?: AbortSignal, silent = false) => {
      const seq = ++requestSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const url = queryKey ? `${endpoint}?${queryKey}` : endpoint;
        const res = await fetch(url, { cache: "no-store", signal });
        const json = await res.json();
        if (signal?.aborted || seq !== requestSeqRef.current) return;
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
        if (!silent && !signal?.aborted && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [endpoint, queryKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal, false);
    return () => controller.abort();
  }, [load]);

  useAutoRefresh(() => {
    if (autoRefresh) return load(undefined, true);
  });

  return { data, loading, error };
}
