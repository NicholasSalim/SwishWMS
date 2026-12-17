"use client";

import Link from "next/link";
import {
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  History,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import {
  canAccessInventoryTab,
  type InventoryTabKey,
} from "@/lib/navigation-access";
import { cn } from "@/lib/utils";

export type { InventoryTabKey };

export function InventoryTabs({ active }: { active: InventoryTabKey }) {
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();

  const tabs: Array<{
    key: InventoryTabKey;
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "balances",
      href: "/inventory",
      label: messages.inventory.tabBalances,
      icon: Boxes,
    },
    {
      key: "movements",
      href: "/inventory/movements",
      label: messages.inventory.tabMovements,
      icon: History,
    },
    {
      key: "stock-counts",
      href: "/inventory/stock-counts",
      label: messages.inventory.tabStockCounts,
      icon: ClipboardCheck,
    },
    {
      key: "adjustments",
      href: "/inventory/adjustments",
      label: messages.inventory.tabAdjustments,
      icon: SlidersHorizontal,
    },
    {
      key: "transfers",
      href: "/inventory/transfers",
      label: messages.inventory.tabTransfers,
      icon: ArrowLeftRight,
    },
    {
      key: "returns",
      href: "/inventory/returns",
      label: messages.inventory.tabReturns,
      icon: RotateCcw,
    },
  ];

  const visibleTabs = tabs.filter((tab) =>
    canAccessInventoryTab(permissions, tab.key),
  );

  return (
    <div className="flex max-w-full flex-nowrap gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1 sm:inline-flex sm:flex-wrap">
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
