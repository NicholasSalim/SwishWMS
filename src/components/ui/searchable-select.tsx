"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { cn } from "@/lib/utils";

export interface SearchableSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  /** Extra space-separated searchable terms (e.g., codes, SKUs, supplier names). */
  keywords?: string;
  /** When true, the option is visible in the dropdown but cannot be selected. */
  disabled?: boolean;
}

interface SearchableSelectProps {
  id?: string;
  options: readonly SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function SearchableSelect({
  id,
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  disabled = false,
  className,
  ariaLabel,
}: SearchableSelectProps) {
  const { messages } = useAppPreferences();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    const terms = q.split(/\s+/).filter(Boolean);
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.sublabel ?? ""} ${opt.keywords ?? ""}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [options, query]);

  useEffect(() => {
    const firstEnabled = filtered.findIndex((opt) => !opt.disabled);
    setActiveIndex(firstEnabled >= 0 ? firstEnabled : 0);
  }, [filtered, open]);

  useEffect(() => {
    if (!open) return;
    // Focus search input when popover opens
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function selectOption(opt: SearchableSelectOption) {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    setQuery("");
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => {
        for (let i = prev + 1; i < filtered.length; i += 1) {
          if (!filtered[i]?.disabled) return i;
        }
        return prev;
      });
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => {
        for (let i = prev - 1; i >= 0; i -= 1) {
          if (!filtered[i]?.disabled) return i;
        }
        return prev;
      });
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[activeIndex];
      if (target && !target.disabled) {
        selectOption(target);
      }
    }
  }

  return (
    <div ref={containerRef} className={cn("relative w-full min-w-0", className)}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-input-bg px-3 text-left text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
        )}
      >
        <span className="min-w-0 flex-1 truncate">
          {selected ? (
            <>
              <span className="font-medium">{selected.label}</span>
              {selected.sublabel ? (
                <span className="ml-1.5 text-xs text-muted-foreground">
                  {selected.sublabel}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-muted-foreground">
              {placeholder ?? messages.common.selectPlaceholder}
            </span>
          )}
        </span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>

      {open ? (
        <div className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg">
          <div className="flex items-center border-b border-border px-2.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={
                searchPlaceholder ?? messages.common.searchOptionsPlaceholder
              }
              className="h-9 w-full bg-transparent px-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>

          <div role="listbox" className="max-h-60 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <p className="px-2.5 py-4 text-center text-xs text-muted-foreground">
                {emptyMessage ?? messages.common.noOptionsFound}
              </p>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === activeIndex && !opt.disabled;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    disabled={opt.disabled}
                    aria-disabled={opt.disabled ? true : undefined}
                    aria-selected={isSelected}
                    onMouseEnter={() => {
                      if (!opt.disabled) setActiveIndex(idx);
                    }}
                    onClick={() => selectOption(opt)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors",
                      opt.disabled
                        ? "cursor-not-allowed opacity-50 text-muted-foreground"
                        : isHighlighted
                          ? "cursor-pointer bg-accent text-foreground"
                          : "cursor-pointer text-foreground hover:bg-accent/70",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{opt.label}</div>
                      {opt.sublabel ? (
                        <div className="truncate text-[11px] text-muted-foreground">
                          {opt.sublabel}
                        </div>
                      ) : null}
                    </div>
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-foreground" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
