"use client";

import { useEffect, useRef } from "react";

interface UseAutoRefreshOptions {
  /** Polling interval in milliseconds while the tab is visible. Default: 60s. */
  intervalMs?: number;
  /** Minimum gap between focus/visibility refreshes to avoid duplicate bursts. Default: 5s. */
  minFocusGapMs?: number;
  /** Toggle auto-refresh on/off. Default: true. */
  enabled?: boolean;
}

/**
 * Silently refreshes read-only queue data:
 * - Polls every `intervalMs` ONLY while the browser tab is active (`!document.hidden`).
 * - Immediately refreshes when the user returns to the tab (`visibilitychange` / `focus`).
 * - Prevents overlapping in-flight refreshes and rapid focus/visibility double-fires.
 */
export function useAutoRefresh(
  onRefresh: () => void | Promise<void>,
  options?: UseAutoRefreshOptions,
): void {
  const intervalMs = options?.intervalMs ?? 60_000;
  const minFocusGapMs = options?.minFocusGapMs ?? 5_000;
  const enabled = options?.enabled ?? true;

  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;

  const inFlightRef = useRef(false);
  const lastRunRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const trigger = async (respectGap: boolean) => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }
      if (inFlightRef.current) {
        return;
      }
      const now = Date.now();
      if (respectGap && now - lastRunRef.current < minFocusGapMs) {
        return;
      }

      inFlightRef.current = true;
      lastRunRef.current = now;
      try {
        await callbackRef.current();
      } finally {
        inFlightRef.current = false;
      }
    };

    const timer = window.setInterval(() => {
      void trigger(false);
    }, intervalMs);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void trigger(true);
      }
    };

    const handleFocus = () => {
      void trigger(true);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [enabled, intervalMs, minFocusGapMs]);
}
