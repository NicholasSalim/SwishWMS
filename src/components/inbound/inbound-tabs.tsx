"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownToLine,
  ClipboardList,
  PackageCheck,
  Truck,
} from "lucide-react";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import {
  canAccessInboundTab,
  type InboundTabKey,
} from "@/lib/navigation-access";
import { cn } from "@/lib/utils";

export type { InboundTabKey };

export function InboundTabs({ active }: { active: InboundTabKey }) {
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();

  const tabs: Array<{
    key: InboundTabKey;
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "po",
      href: "/inbound/purchase-orders",
      label: messages.inbound.tabPurchaseOrders,
      icon: ClipboardList,
    },
    {
      key: "deliveries",
      href: "/inbound/deliveries",
      label: messages.inbound.tabDeliveries,
      icon: Truck,
    },
    {
      key: "receiving",
      href: "/inbound/receiving",
      label: messages.inbound.tabReceiving,
      icon: PackageCheck,
    },
    {
      key: "putaway",
      href: "/inbound/putaway",
      label: messages.inbound.tabPutaway,
      icon: ArrowDownToLine,
    },
    {
      key: "discrepancies",
      href: "/inbound/discrepancies",
      label: messages.inbound.tabDiscrepancies,
      icon: AlertTriangle,
    },
  ];

  const visibleTabs = tabs.filter((tab) =>
    canAccessInboundTab(permissions, tab.key),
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
