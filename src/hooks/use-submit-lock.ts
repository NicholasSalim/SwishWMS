"use client";

import { useCallback, useRef, useState } from "react";

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Synchronous double-submit guard + Idempotency-Key manager for forms and single actions.
 *
 * - Prevents rapid double-clicks / Enter+click before React re-renders `disabled`.
 * - When `keepLockedOnSuccess` is true (e.g. right before `router.push`), keeps the
 *   button locked until unmount so the user cannot submit again during async navigation.
 * - Sends a unique `Idempotency-Key` per submission intent and rotates it after completion
 *   or error so subsequent distinct actions get a fresh key.
 */
export function useSubmitLock() {
  const [submitting, setSubmitting] = useState(false);
  const lockRef = useRef(false);
  const keyRef = useRef<string | null>(null);

  const run = useCallback(
    async (
      fn: (idempotencyKey: string) => Promise<boolean | void>,
      options?: { keepLockedOnSuccess?: boolean },
    ): Promise<boolean> => {
      if (lockRef.current) return false;
      lockRef.current = true;
      setSubmitting(true);

      if (!keyRef.current) {
        keyRef.current = createIdempotencyKey();
      }
      const key = keyRef.current;

      let keepLocked = false;
      try {
        const result = await fn(key);
        const succeeded = result !== false;
        if (succeeded && options?.keepLockedOnSuccess) {
          keepLocked = true;
        } else {
          keyRef.current = createIdempotencyKey();
        }
        return succeeded;
      } catch {
        keyRef.current = createIdempotencyKey();
        return false;
      } finally {
        if (!keepLocked) {
          lockRef.current = false;
          setSubmitting(false);
        }
      }
    },
    [],
  );

  return { submitting, run };
}

/**
 * Synchronous per-item double-submit guard for table/list row actions.
 */
export function useKeyedSubmitLock() {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const lockRef = useRef<Set<string>>(new Set());

  const runFor = useCallback(
    async (
      rowKey: string,
      fn: (idempotencyKey: string) => Promise<void>,
    ): Promise<boolean> => {
      if (lockRef.current.has(rowKey)) return false;
      lockRef.current.add(rowKey);
      setBusyKey(rowKey);
      const idempotencyKey = createIdempotencyKey();
      try {
        await fn(idempotencyKey);
        return true;
      } finally {
        lockRef.current.delete(rowKey);
        setBusyKey((prev) => (prev === rowKey ? null : prev));
      }
    },
    [],
  );

  return { busyKey, runFor };
}
