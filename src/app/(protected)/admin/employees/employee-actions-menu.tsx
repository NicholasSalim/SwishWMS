"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";

interface EmployeeActionsMenuProps {
  employeeId: string;
  employeeName: string;
  status: "PENDING_ACTIVATION" | "ACTIVE" | "DEACTIVATED";
  activeSessionsCount: number;
  isCurrentUser: boolean;
  canUpdate: boolean;
  canRecover: boolean;
  canRevokeSessions: boolean;
  canDeactivate: boolean;
  disabled: boolean;
  onRevokeSessions: () => void;
  onReactivate: () => void;
  onDeactivate: () => void;
}

export function EmployeeActionsMenu({
  employeeId,
  employeeName,
  status,
  activeSessionsCount,
  isCurrentUser,
  canUpdate,
  canRecover,
  canRevokeSessions,
  canDeactivate,
  disabled,
  onRevokeSessions,
  onReactivate,
  onDeactivate,
}: EmployeeActionsMenuProps) {
  const { messages } = useAppPreferences();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    right: number;
    openUp: boolean;
  }>({ top: 0, right: 0, openUp: false });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const showEdit = canUpdate;
  const showRecover =
    canRecover && status !== "DEACTIVATED" && !isCurrentUser;
  const showRevoke =
    canRevokeSessions && activeSessionsCount > 0 && !isCurrentUser;
  const showReactivate = canDeactivate && status === "DEACTIVATED";
  const showDeactivate =
    canDeactivate && status !== "DEACTIVATED" && !isCurrentUser;

  const hasAnyAction =
    showEdit || showRecover || showRevoke || showReactivate || showDeactivate;

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    function handleScrollOrResize() {
      setOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open]);

  if (!hasAnyAction) {
    return null;
  }

  function handleToggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 200;
    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(8, window.innerWidth - rect.right),
      openUp,
    });
    setOpen(true);
  }

  const hasUpperActions =
    showEdit || showRecover || showRevoke || showReactivate;

  return (
    <div className="inline-flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        suppressHydrationWarning
        disabled={disabled}
        onClick={handleToggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${messages.employees.colActions}: ${employeeName}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          style={{
            position: "fixed",
            top: coords.top,
            right: coords.right,
            transform: coords.openUp ? "translateY(-100%)" : undefined,
          }}
          className="z-50 w-44 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {showEdit ? (
            <Link
              href={`/admin/employees/${employeeId}/edit`}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
            >
              {messages.employees.actionEdit}
            </Link>
          ) : null}

          {showRecover ? (
            <Link
              href={`/admin/employees/${employeeId}/recover`}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
            >
              {messages.employees.actionRecover}
            </Link>
          ) : null}

          {showRevoke ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onRevokeSessions();
              }}
              className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent cursor-pointer"
            >
              {messages.employees.actionRevokeSessions}
            </button>
          ) : null}

          {showReactivate ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onReactivate();
              }}
              className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent cursor-pointer"
            >
              {messages.employees.actionReactivate}
            </button>
          ) : null}

          {showDeactivate ? (
            <>
              {hasUpperActions ? (
                <div className="my-1 border-t border-border" />
              ) : null}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onDeactivate();
                }}
                className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 cursor-pointer"
              >
                {messages.employees.actionDeactivate}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
