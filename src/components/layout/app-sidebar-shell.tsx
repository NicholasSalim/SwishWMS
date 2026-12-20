"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Boxes,
  Building2,
  Check,
  ChevronRight,
  ChevronsUpDown,
  ClipboardList,
  FileClock,
  Languages,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  PackageOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { SwishLogo } from "@/components/ui/swish-logo";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { cn } from "@/lib/utils";

interface AppSidebarShellProps {
  actor: {
    fullName: string;
    employeeCode: string;
    email: string;
  };
  inboundHref: string | null;
  outboundHref: string | null;
  inventoryHref: string | null;
  canReadReports: boolean;
  canReadWarehouses: boolean;
  canReadMasterData: boolean;
  canReadPartners: boolean;
  canReadEmployees: boolean;
  canReadAuditLogs: boolean;
  children: React.ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return "U";
  const last = parts[parts.length - 1];
  if (parts.length === 1 || !last) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function AppSidebarShell({
  actor,
  inboundHref,
  outboundHref,
  inventoryHref,
  canReadReports,
  canReadWarehouses,
  canReadMasterData,
  canReadPartners,
  canReadEmployees,
  canReadAuditLogs,
  children,
}: AppSidebarShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme, locale, setLocale, messages } = useAppPreferences();
  const toast = useToast();
  const { submitting: loggingOut, run: runLogout } = useSubmitLock();

  // Desktop starts expanded; mobile starts squeezed (compact icon rail).
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [openSubmenu, setOpenSubmenu] = useState<"theme" | "language" | null>(
    null,
  );

  const accountRef = useRef<HTMLDivElement | null>(null);

  // Close mobile drawer and account menu on route change
  useEffect(() => {
    setMobileExpanded(false);
    setAccountOpen(false);
    setOpenSubmenu(null);
  }, [pathname]);

  // Close account menu on outside click or Escape
  useEffect(() => {
    if (!accountOpen) {
      setOpenSubmenu(null);
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target as Node)
      ) {
        setAccountOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountOpen]);

  async function handleLogout() {
    await runLogout(
      async () => {
        try {
          const res = await fetch("/api/v1/auth/logout", { method: "POST" });
          if (!res.ok) {
            toast.error(messages.common.networkError);
            return false;
          }
          router.push("/login");
          router.refresh();
          return true;
        } catch {
          toast.error(messages.common.networkError);
          return false;
        }
      },
      { keepLockedOnSuccess: true },
    );
  }

  const navItems = [
    {
      href: "/dashboard",
      matchPrefix: "/dashboard",
      label: messages.nav.dashboard,
      icon: LayoutDashboard,
      visible: true,
    },
    {
      href: inboundHref ?? "/inbound",
      matchPrefix: "/inbound",
      label: messages.nav.inbound,
      icon: ClipboardList,
      visible: inboundHref !== null,
    },
    {
      href: outboundHref ?? "/outbound",
      matchPrefix: "/outbound",
      label: messages.nav.outbound,
      icon: PackageOpen,
      visible: outboundHref !== null,
    },
    {
      href: inventoryHref ?? "/inventory",
      matchPrefix: "/inventory",
      label: messages.nav.inventory,
      icon: Boxes,
      visible: inventoryHref !== null,
    },
    {
      href: "/reports",
      matchPrefix: "/reports",
      label: messages.nav.reports,
      icon: BarChart3,
      visible: canReadReports,
    },
    {
      href: "/warehouses",
      matchPrefix: "/warehouses",
      label: messages.nav.warehouses,
      icon: Warehouse,
      visible: canReadWarehouses,
    },
    {
      href: "/products",
      matchPrefix: "/products",
      label: messages.nav.products,
      icon: Package,
      visible: canReadMasterData,
    },
    {
      href: "/suppliers",
      matchPrefix: "/suppliers",
      label: messages.nav.suppliers,
      icon: Truck,
      visible: canReadPartners,
    },
    {
      href: "/customers",
      matchPrefix: "/customers",
      label: messages.nav.customers,
      icon: Building2,
      visible: canReadPartners,
    },
    {
      href: "/admin/employees",
      matchPrefix: "/admin/employees",
      label: messages.nav.employees,
      icon: Users,
      visible: canReadEmployees,
    },
    {
      href: "/admin/audit-logs",
      matchPrefix: "/admin/audit-logs",
      label: messages.nav.auditLogs,
      icon: FileClock,
      visible: canReadAuditLogs,
    },
  ].filter((item) => item.visible);

  const initials = getInitials(actor.fullName);

  // Whether labels are visible depends on viewport:
  // - mobile (< md): visible only when mobileExpanded
  // - desktop (md+): visible when !desktopCollapsed
  const labelVisibilityClass = cn(
    mobileExpanded ? "inline-flex" : "hidden",
    desktopCollapsed ? "md:hidden" : "md:inline-flex",
  );

  const sidebarWidthClass = cn(
    mobileExpanded ? "w-64" : "w-14",
    desktopCollapsed ? "md:w-14" : "md:w-60",
  );

  const popoverPositionClass = cn(
    "absolute z-50 w-60 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg",
    mobileExpanded
      ? "bottom-full left-2 right-2 mb-2 w-auto"
      : "bottom-2 left-full ml-2",
    desktopCollapsed
      ? "md:bottom-2 md:left-full md:right-auto md:mb-0 md:ml-2 md:w-60"
      : "md:bottom-full md:left-2 md:right-2 md:mb-2 md:ml-0 md:w-auto",
  );

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      {/* Mobile backdrop when sidebar is expanded */}
      {mobileExpanded ? (
        <div
          aria-hidden="true"
          onClick={() => setMobileExpanded(false)}
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px] md:hidden"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 md:sticky md:top-0 md:h-dvh md:shrink-0 print:hidden",
          sidebarWidthClass,
        )}
      >
        {/* Brand + Expand/Collapse */}
        <div className="flex h-14 items-center justify-between border-b border-border px-2.5">
          <Link
            href="/dashboard"
            className={cn(
              "items-center gap-2.5 overflow-hidden px-1 text-sm font-semibold tracking-tight",
              mobileExpanded ? "flex" : "hidden",
              desktopCollapsed ? "md:hidden" : "md:flex",
            )}
          >
            <SwishLogo className="h-7 w-7 shrink-0 text-foreground" />
            <span className={cn("truncate", labelVisibilityClass)}>
              {messages.app.title}
            </span>
          </Link>

          {/* Mobile expand/collapse toggle */}
          <button
            type="button"
            onClick={() => setMobileExpanded((prev) => !prev)}
            aria-label={
              mobileExpanded
                ? messages.nav.collapseSidebar
                : messages.nav.expandSidebar
            }
            title={
              mobileExpanded
                ? messages.nav.collapseSidebar
                : messages.nav.expandSidebar
            }
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer md:hidden",
              !mobileExpanded && "mx-auto",
            )}
          >
            {mobileExpanded ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </button>

          {/* Desktop collapse/expand toggle */}
          <button
            type="button"
            onClick={() => setDesktopCollapsed((prev) => !prev)}
            aria-label={
              desktopCollapsed
                ? messages.nav.expandSidebar
                : messages.nav.collapseSidebar
            }
            title={
              desktopCollapsed
                ? messages.nav.expandSidebar
                : messages.nav.collapseSidebar
            }
            className={cn(
              "hidden h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer md:inline-flex",
              desktopCollapsed && "mx-auto",
            )}
          >
            {desktopCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label={messages.nav.mainNavigation}
          className="flex-1 space-y-1 overflow-y-auto p-2"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href ||
              (item.matchPrefix !== "/dashboard" &&
                (pathname === item.matchPrefix ||
                  pathname.startsWith(`${item.matchPrefix}/`)));

            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                  !mobileExpanded && "justify-center px-0",
                  desktopCollapsed
                    ? "md:justify-center md:px-0"
                    : "md:justify-start md:px-2.5",
                  isActive
                    ? "bg-accent font-medium text-foreground"
                    : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className={cn("truncate", labelVisibilityClass)}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Bottom-left Account Section */}
        <div ref={accountRef} className="relative border-t border-border p-2">
          {accountOpen ? (
            <div role="menu" className={popoverPositionClass}>
              {/* Identity header */}
              <div className="border-b border-border px-2.5 py-2">
                <p className="truncate text-xs font-medium text-foreground">
                  {actor.fullName}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {actor.email}
                </p>
              </div>

              {/* Account routes */}
              <div className="space-y-0.5 py-1">
                <Link
                  href="/settings/account"
                  role="menuitem"
                  onClick={() => setAccountOpen(false)}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent"
                >
                  <Settings className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>{messages.nav.accountSettings}</span>
                </Link>
              </div>

              {/* Theme & Language flyout submenus */}
              <div className="space-y-0.5 border-y border-border py-1">
                <div className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={openSubmenu === "theme"}
                    onClick={() =>
                      setOpenSubmenu((prev) =>
                        prev === "theme" ? null : "theme",
                      )
                    }
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent cursor-pointer",
                      openSubmenu === "theme" && "bg-accent",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      {theme === "dark" ? (
                        <Moon className="h-3.5 w-3.5 text-muted-foreground" />
                      ) : (
                        <Sun className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                      <span>{messages.nav.theme}</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                  {openSubmenu === "theme" ? (
                    <div
                      role="menu"
                      className="mt-1 space-y-0.5 rounded-md border border-border/60 bg-muted/40 p-1 text-popover-foreground md:absolute md:top-0 md:left-full md:z-50 md:mt-0 md:ml-1.5 md:w-40 md:rounded-lg md:border-border md:bg-popover md:shadow-lg"
                    >
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={theme === "dark"}
                        onClick={() => {
                          setTheme("dark");
                          setOpenSubmenu(null);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Moon className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{messages.nav.dark}</span>
                        </span>
                        {theme === "dark" ? (
                          <Check className="h-3.5 w-3.5 text-foreground" />
                        ) : null}
                      </button>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={theme === "light"}
                        onClick={() => {
                          setTheme("light");
                          setOpenSubmenu(null);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Sun className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{messages.nav.light}</span>
                        </span>
                        {theme === "light" ? (
                          <Check className="h-3.5 w-3.5 text-foreground" />
                        ) : null}
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={openSubmenu === "language"}
                    onClick={() =>
                      setOpenSubmenu((prev) =>
                        prev === "language" ? null : "language",
                      )
                    }
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent cursor-pointer",
                      openSubmenu === "language" && "bg-accent",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Languages className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{messages.nav.language}</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                  {openSubmenu === "language" ? (
                    <div
                      role="menu"
                      className="mt-1 space-y-0.5 rounded-md border border-border/60 bg-muted/40 p-1 text-popover-foreground md:absolute md:top-0 md:left-full md:z-50 md:mt-0 md:ml-1.5 md:w-44 md:rounded-lg md:border-border md:bg-popover md:shadow-lg"
                    >
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={locale === "id"}
                        onClick={() => {
                          setLocale("id");
                          setOpenSubmenu(null);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent cursor-pointer"
                      >
                        <span>Bahasa Indonesia</span>
                        {locale === "id" ? (
                          <Check className="h-3.5 w-3.5 text-foreground" />
                        ) : null}
                      </button>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={locale === "en"}
                        onClick={() => {
                          setLocale("en");
                          setOpenSubmenu(null);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent cursor-pointer"
                      >
                        <span>English</span>
                        {locale === "en" ? (
                          <Check className="h-3.5 w-3.5 text-foreground" />
                        ) : null}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Logout */}
              <div className="pt-1">
                <button
                  type="button"
                  role="menuitem"
                  disabled={loggingOut}
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>
                    {loggingOut ? messages.nav.loggingOut : messages.nav.logout}
                  </span>
                </button>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setAccountOpen((prev) => !prev)}
            aria-expanded={accountOpen}
            aria-haspopup="menu"
            aria-label={messages.nav.accountMenu}
            title={`${actor.fullName} (${actor.employeeCode})`}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-accent cursor-pointer",
              !mobileExpanded && "justify-center",
              desktopCollapsed
                ? "md:justify-center"
                : "md:justify-between",
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-[11px] font-semibold text-secondary-foreground">
                {initials}
              </span>
              <div
                className={cn(
                  "min-w-0 flex-col",
                  mobileExpanded ? "flex" : "hidden",
                  desktopCollapsed ? "md:hidden" : "md:flex",
                )}
              >
                <span className="truncate text-xs font-medium leading-tight text-foreground">
                  {actor.fullName}
                </span>
                <span className="truncate font-mono text-[11px] leading-tight text-muted-foreground">
                  {actor.employeeCode}
                </span>
              </div>
            </div>
            <ChevronsUpDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-muted-foreground",
                labelVisibilityClass,
              )}
            />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-w-0 flex-1 pl-14 md:pl-0 print:pl-0">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 md:px-8 md:py-8">
          {children}
        </div>
      </main>
    </div>
  );
}
