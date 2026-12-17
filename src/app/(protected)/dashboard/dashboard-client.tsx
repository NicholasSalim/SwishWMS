"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  Boxes,
  Building2,
  ClipboardList,
  FileClock,
  Package,
  PackageOpen,
  Settings,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type PendingTaskKey =
  | "pendingPutaways"
  | "pendingPicks"
  | "pendingCheckPack"
  | "stagedShipments"
  | "pendingAdjustments"
  | "openDiscrepancies"
  | "activeStockCounts"
  | "pendingReturns";

interface DashboardTaskItem {
  key: string;
  href: string;
  count: number;
  tone: "default" | "warning";
}

interface DashboardClientProps {
  fullName: string;
  employeeCode: string;
  roles: readonly string[];
  warehousesCount: number;
  permissionsCount: number;
  pendingTasks: DashboardTaskItem[];
  inboundHref: string | null;
  outboundHref: string | null;
  inventoryHref: string | null;
  canReadReports: boolean;
  canReadWarehouses: boolean;
  canReadMasterData: boolean;
  canReadPartners: boolean;
  canReadEmployees: boolean;
  canReadAuditLogs: boolean;
}

export function DashboardClient({
  fullName,
  employeeCode,
  roles,
  warehousesCount,
  permissionsCount,
  pendingTasks,
  inboundHref,
  outboundHref,
  inventoryHref,
  canReadReports,
  canReadWarehouses,
  canReadMasterData,
  canReadPartners,
  canReadEmployees,
  canReadAuditLogs,
}: DashboardClientProps) {
  const { messages } = useAppPreferences();

  const quickLinks: Array<{
    title: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [];

  if (inboundHref) {
    quickLinks.push({
      title: messages.nav.inbound,
      href: inboundHref,
      icon: ClipboardList,
    });
  }

  if (outboundHref) {
    quickLinks.push({
      title: messages.nav.outbound,
      href: outboundHref,
      icon: PackageOpen,
    });
  }

  if (inventoryHref) {
    quickLinks.push({
      title: messages.nav.inventory,
      href: inventoryHref,
      icon: Boxes,
    });
  }

  if (canReadReports) {
    quickLinks.push({
      title: messages.nav.reports,
      href: "/reports",
      icon: BarChart3,
    });
  }

  if (canReadWarehouses) {
    quickLinks.push({
      title: messages.nav.warehouses,
      href: "/warehouses",
      icon: Warehouse,
    });
  }

  if (canReadMasterData) {
    quickLinks.push({
      title: messages.nav.products,
      href: "/products",
      icon: Package,
    });
  }

  if (canReadPartners) {
    quickLinks.push({
      title: messages.nav.suppliers,
      href: "/suppliers",
      icon: Truck,
    });
    quickLinks.push({
      title: messages.nav.customers,
      href: "/customers",
      icon: Building2,
    });
  }

  if (canReadEmployees) {
    quickLinks.push({
      title: messages.nav.employees,
      href: "/admin/employees",
      icon: Users,
    });
  }

  if (canReadAuditLogs) {
    quickLinks.push({
      title: messages.nav.auditLogs,
      href: "/admin/audit-logs",
      icon: FileClock,
    });
  }

  quickLinks.push({
    title: messages.nav.accountSettings,
    href: "/settings/account",
    icon: Settings,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {messages.dashboard.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {fullName} ·{" "}
            <span className="font-mono text-xs">{employeeCode}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {roles.map((role) => (
            <Badge key={role} variant="secondary">
              {role}
            </Badge>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <span className="text-xs font-medium text-muted-foreground">
              {messages.dashboard.activeRoles}
            </span>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {roles.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <span className="text-xs font-medium text-muted-foreground">
              {messages.dashboard.assignedWarehouses}
            </span>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {warehousesCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <span className="text-xs font-medium text-muted-foreground">
              {messages.dashboard.activePermissions}
            </span>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {permissionsCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {pendingTasks.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
            {messages.dashboard.pendingTasksTitle}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {pendingTasks.map((task) => {
              const labelMap = messages.dashboard.pendingTaskLabels as Record<
                PendingTaskKey,
                string
              >;
              const label = labelMap[task.key as PendingTaskKey] ?? task.key;
              return (
                <Link key={task.key} href={task.href} className="group block">
                  <Card
                    className={cn(
                      "transition-colors group-hover:bg-accent/60",
                      task.tone === "warning" &&
                        "border-amber-500/40 bg-amber-500/5",
                    )}
                  >
                    <CardContent className="flex items-center justify-between p-4">
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-xs font-medium text-muted-foreground">
                          {label}
                        </p>
                        <p
                          className={cn(
                            "text-2xl font-semibold tabular-nums",
                            task.count > 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-foreground",
                          )}
                        >
                          {task.count}
                        </p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
          {messages.dashboard.quickAccess}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className="group block">
                <Card className="transition-colors group-hover:bg-accent/60">
                  <CardContent className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground group-hover:text-foreground">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="text-sm font-medium">{item.title}</span>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
