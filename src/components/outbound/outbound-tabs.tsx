"use client";

import Link from "next/link";
import {
  Box,
  ClipboardList,
  FileText,
  PackageCheck,
  Truck,
} from "lucide-react";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import {
  canAccessOutboundTab,
  type OutboundTabKey,
} from "@/lib/navigation-access";
import { cn } from "@/lib/utils";

export type { OutboundTabKey };

export function OutboundTabs({ active }: { active: OutboundTabKey }) {
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();

  const tabs: Array<{
    key: OutboundTabKey;
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "so",
      href: "/outbound/sales-orders",
      label: messages.outbound.tabSalesOrders,
      icon: ClipboardList,
    },
    {
      key: "do",
      href: "/outbound/delivery-orders",
      label: messages.outbound.tabDeliveryOrders,
      icon: FileText,
    },
    {
      key: "picking",
      href: "/outbound/picking",
      label: messages.outbound.tabPicking,
      icon: PackageCheck,
    },
    {
      key: "packing",
      href: "/outbound/packing",
      label: messages.outbound.tabPacking,
      icon: Box,
    },
    {
      key: "shipments",
      href: "/outbound/shipments",
      label: messages.outbound.tabDispatch,
      icon: Truck,
    },
  ];

  const visibleTabs = tabs.filter((tab) =>
    canAccessOutboundTab(permissions, tab.key),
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
