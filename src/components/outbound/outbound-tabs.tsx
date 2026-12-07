"use client";

import Link from "next/link";
import {
  ClipboardList,
  FileText,
  PackageCheck,
  Truck,
} from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { cn } from "@/lib/utils";

export type OutboundTabKey = "so" | "do" | "picking" | "shipments";

export function OutboundTabs({ active }: { active: OutboundTabKey }) {
  const { messages } = useAppPreferences();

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
      key: "shipments",
      href: "/outbound/shipments",
      label: messages.outbound.tabDispatch,
      icon: Truck,
    },
  ];

  return (
    <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-1">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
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
