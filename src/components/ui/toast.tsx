"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastVariant = "success" | "warning" | "error";

interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  fadingOut: boolean;
}

interface ToastContextValue {
  success: (message: string) => string;
  warning: (message: string) => string;
  error: (message: string) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const SUCCESS_DURATION_MS = 5000;
const FADE_DURATION_MS = 300;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>[]>>(
    new Map(),
  );

  const clearTimersFor = useCallback((id: string) => {
    const list = timersRef.current.get(id);
    if (list) {
      for (const t of list) clearTimeout(t);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimersFor(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimersFor],
  );

  const clear = useCallback(() => {
    for (const list of timersRef.current.values()) {
      for (const t of list) clearTimeout(t);
    }
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const addToast = useCallback(
    (variant: ToastVariant, message: string): string => {
      const normalized = message.trim();
      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => {
        // When an action succeeds, clear any lingering error/warning toasts
        // and deduplicate identical active toasts so repeated clicks don't stack.
        const base =
          variant === "success"
            ? prev.filter((t) => t.variant === "success")
            : prev.filter(
                (t) => !(t.variant === variant && t.message === normalized),
              );
        return [...base, { id, variant, message: normalized, fadingOut: false }];
      });

      // Only success messages auto-fade after 5 seconds.
      // Errors and warnings remain visible until explicitly dismissed or resolved.
      if (variant === "success") {
        const fadeTimer = setTimeout(() => {
          setToasts((prev) =>
            prev.map((t) => (t.id === id ? { ...t, fadingOut: true } : t)),
          );
        }, SUCCESS_DURATION_MS - FADE_DURATION_MS);

        const removeTimer = setTimeout(() => {
          clearTimersFor(id);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, SUCCESS_DURATION_MS);

        timersRef.current.set(id, [fadeTimer, removeTimer]);
      }

      return id;
    },
    [clearTimersFor],
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const list of map.values()) {
        for (const t of list) clearTimeout(t);
      }
      map.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (message: string) => addToast("success", message),
      warning: (message: string) => addToast("warning", message),
      error: (message: string) => addToast("error", message),
      dismiss,
      clear,
    }),
    [addToast, dismiss, clear],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:w-full sm:max-w-sm print:hidden"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.variant === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm shadow-lg backdrop-blur-sm transition-all duration-300",
              toast.fadingOut ? "translate-y-1 opacity-0" : "translate-y-0 opacity-100",
              toast.variant === "success" &&
                "border-emerald-500/30 bg-card text-foreground",
              toast.variant === "warning" &&
                "border-amber-500/40 bg-card text-foreground",
              toast.variant === "error" &&
                "border-destructive/50 bg-card text-destructive",
            )}
          >
            {toast.variant === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            ) : toast.variant === "warning" ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            )}

            <p className="flex-1 leading-snug">{toast.message}</p>

            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
