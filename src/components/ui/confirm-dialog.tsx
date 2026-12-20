"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Button } from "@/components/ui/button";

export interface ConfirmOptions {
  title?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmDialogContext = createContext<ConfirmFn | null>(null);

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

export function ConfirmDialogProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { messages } = useAppPreferences();
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback<ConfirmFn>((input) => {
    const options: ConfirmOptions =
      typeof input === "string" ? { description: input } : input;
    return new Promise<boolean>((resolve) => {
      setPending((prev) => {
        if (prev) prev.resolve(false);
        return { options, resolve };
      });
    });
  }, []);

  const handleClose = useCallback((result: boolean) => {
    setPending((prev) => {
      if (prev) prev.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pending) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [pending, handleClose]);

  return (
    <ConfirmDialogContext.Provider value={confirm}>
      {children}

      {pending ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              handleClose(false);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-description"
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl"
          >
            <div className="flex items-start gap-3.5">
              <div
                className={
                  pending.options.destructive
                    ? "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-destructive/40 bg-destructive/10 text-destructive"
                    : "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-foreground"
                }
              >
                {pending.options.destructive ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : (
                  <HelpCircle className="h-4 w-4" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <h2
                  id="confirm-dialog-title"
                  className="text-base font-semibold tracking-tight text-foreground"
                >
                  {pending.options.title ?? messages.common.confirmTitle}
                </h2>
                <p
                  id="confirm-dialog-description"
                  className="text-sm leading-relaxed text-muted-foreground"
                >
                  {pending.options.description}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <Button
                autoFocus={Boolean(pending.options.destructive)}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleClose(false)}
              >
                {pending.options.cancelLabel ?? messages.common.cancel}
              </Button>
              <Button
                autoFocus={!pending.options.destructive}
                type="button"
                variant={pending.options.destructive ? "destructive" : "default"}
                size="sm"
                onClick={() => handleClose(true)}
              >
                {pending.options.confirmLabel ?? messages.common.confirmButton}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmDialogContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmDialogContext);
  if (!ctx) {
    throw new Error("useConfirm must be used within ConfirmDialogProvider");
  }
  return ctx;
}
