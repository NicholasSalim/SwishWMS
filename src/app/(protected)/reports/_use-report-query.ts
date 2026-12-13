"use client";

import { useEffect, useRef, useState } from "react";

export function useReportQuery<TPayload>({
  endpoint,
  params,
  fallbackError,
  networkError,
}: {
  endpoint: string;
  params: Record<string, string | undefined>;
  fallbackError: string;
  networkError: string;
}) {
  const [data, setData] = useState<TPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(null);

    const url = queryKey ? `${endpoint}?${queryKey}` : endpoint;
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!active || controller.signal.aborted) return;
        if (!res.ok) {
          setError(json.error?.message ?? json.message ?? fallbackRef.current);
          return;
        }
        setData(json as TPayload);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (active) setError(networkRef.current);
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [endpoint, queryKey]);

  return { data, loading, error };
}
