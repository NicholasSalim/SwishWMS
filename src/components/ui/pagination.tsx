"use client";

import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { isValidNumericPaste, shouldBlockNumericKey } from "@/lib/numeric-input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  loading?: boolean;
  onPageChange: (page: number) => void;
}

type PageToken = number | "ellipsis-left" | "ellipsis-right";

function buildPageTokens(page: number, totalPages: number): PageToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const tokens: PageToken[] = [1];

  if (page <= 4) {
    tokens.push(2, 3, 4, 5, "ellipsis-right", totalPages);
    return tokens;
  }

  if (page >= totalPages - 3) {
    tokens.push(
      "ellipsis-left",
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    );
    return tokens;
  }

  tokens.push(
    "ellipsis-left",
    page - 1,
    page,
    page + 1,
    "ellipsis-right",
    totalPages,
  );
  return tokens;
}

export function Pagination({
  page,
  pageSize,
  total,
  totalPages,
  loading = false,
  onPageChange,
}: PaginationProps) {
  const { messages } = useAppPreferences();
  const jumpInputId = useId();
  const [jumpValue, setJumpValue] = useState(String(page));

  useEffect(() => {
    setJumpValue(String(page));
  }, [page]);

  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);
  const tokens = buildPageTokens(page, totalPages);

  function handleJumpSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number.parseInt(jumpValue, 10);
    if (Number.isNaN(parsed)) {
      setJumpValue(String(page));
      return;
    }
    const clamped = Math.min(Math.max(1, parsed), totalPages);
    setJumpValue(String(clamped));
    if (clamped !== page) {
      onPageChange(clamped);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="tabular-nums">
          {loading ? (
            <Skeleton className="h-4 w-36" />
          ) : (
            `${messages.common.showing} ${startItem}–${endItem} ${messages.common.of} ${total}`
          )}
        </div>
        <div className="tabular-nums">
          {messages.common.rowsPerPage}: {pageSize}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={loading || page <= 1}
          aria-label={messages.common.previousPage}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-40 cursor-pointer sm:h-9 sm:w-9"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {tokens.map((token) => {
          if (typeof token !== "number") {
            return (
              <span
                key={token}
                className="inline-flex h-8 w-5 items-center justify-center text-xs text-muted-foreground select-none sm:h-9 sm:w-7"
              >
                …
              </span>
            );
          }

          const isCurrent = token === page;
          return (
            <button
              key={token}
              type="button"
              onClick={() => onPageChange(token)}
              disabled={loading || isCurrent}
              aria-current={isCurrent ? "page" : undefined}
              className={cn(
                "inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-medium tabular-nums transition-colors cursor-pointer disabled:cursor-default sm:h-9 sm:min-w-9 sm:px-2.5 sm:text-sm",
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-card text-foreground hover:bg-accent",
              )}
            >
              {token}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={loading || page >= totalPages}
          aria-label={messages.common.nextPage}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-40 cursor-pointer sm:h-9 sm:w-9"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        {totalPages > 1 ? (
          <form
            onSubmit={handleJumpSubmit}
            className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs text-muted-foreground sm:ml-2 sm:w-auto sm:pt-0"
          >
            <label htmlFor={jumpInputId} className="sr-only">
              {messages.common.goToPage}
            </label>
            <span>{messages.common.goToPage}</span>
            <input
              id={jumpInputId}
              type="number"
              min={1}
              max={totalPages}
              step={1}
              inputMode="numeric"
              value={jumpValue}
              onChange={(e) => setJumpValue(e.target.value)}
              onKeyDown={(e) => {
                if (
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.altKey &&
                  shouldBlockNumericKey(e.key, {
                    allowNegative: false,
                    allowDecimal: false,
                  })
                ) {
                  e.preventDefault();
                }
              }}
              onPaste={(e) => {
                if (
                  !isValidNumericPaste(e.clipboardData.getData("text"), {
                    allowNegative: false,
                    allowDecimal: false,
                  })
                ) {
                  e.preventDefault();
                }
              }}
              disabled={loading}
              aria-label={messages.common.goToPage}
              className="h-9 w-16 rounded-lg border border-input bg-input-bg px-2 text-center text-sm text-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </form>
        ) : null}
      </div>
    </div>
  );
}
