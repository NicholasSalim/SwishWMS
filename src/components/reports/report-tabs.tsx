"use client";

import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Boxes,
  History,
} from "lucide-react";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { canAccessUserActivityReport } from "@/lib/navigation-access";
import { cn } from "@/lib/utils";

export type ReportTabKey =
  | "stock"
  | "movements"
  | "performance"
  | "exceptions"
  | "user-activity";

export function ReportTabs({ active }: { active: ReportTabKey }) {
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();
  const canViewUserActivity = canAccessUserActivityReport(permissions);

  const tabs: Array<{
    key: ReportTabKey;
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "stock",
      href: "/reports",
      label: messages.reports.tabs.stock,
      icon: Boxes,
    },
    {
      key: "movements",
      href: "/reports/movements",
      label: messages.reports.tabs.movements,
      icon: History,
    },
    {
      key: "performance",
      href: "/reports/performance",
      label: messages.reports.tabs.performance,
      icon: BarChart3,
    },
    {
      key: "exceptions",
      href: "/reports/exceptions",
      label: messages.reports.tabs.exceptions,
      icon: AlertTriangle,
    },
    {
      key: "user-activity",
      href: "/reports/user-activity",
      label: messages.reports.tabs.userActivity,
      icon: Activity,
    },
  ];

  const visibleTabs = tabs.filter(
    (tab) => tab.key !== "user-activity" || canViewUserActivity,
  );

  return (
    <div className="flex max-w-full flex-nowrap gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1 sm:inline-flex sm:flex-wrap print:hidden">
      {visibleTabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={cn(
              "inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              isActive
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
