import type { PermissionKey } from "@/server/security/permissions";

export type PermissionLookup = ReadonlySet<PermissionKey> | readonly PermissionKey[];

function hasPerm(perms: PermissionLookup, key: PermissionKey): boolean {
  if (perms instanceof Set) {
    return perms.has(key);
  }
  return (perms as readonly PermissionKey[]).includes(key);
}

export type InboundTabKey =
  | "po"
  | "deliveries"
  | "receiving"
  | "putaway"
  | "discrepancies";

export type OutboundTabKey = "so" | "do" | "picking" | "packing" | "shipments";

export type InventoryTabKey =
  | "balances"
  | "movements"
  | "stock-counts"
  | "adjustments"
  | "transfers"
  | "returns";

export function canAccessInboundTab(
  perms: PermissionLookup,
  tab: InboundTabKey,
): boolean {
  switch (tab) {
    case "po":
      return hasPerm(perms, "po:read");
    case "deliveries":
      return (
        hasPerm(perms, "po:read") ||
        hasPerm(perms, "inbound_delivery:manage") ||
        hasPerm(perms, "receiving:execute")
      );
    case "receiving":
      return (
        hasPerm(perms, "receiving:execute") ||
        hasPerm(perms, "grn:confirm") ||
        hasPerm(perms, "grn:reverse") ||
        hasPerm(perms, "po:read") ||
        hasPerm(perms, "discrepancy:investigate") ||
        hasPerm(perms, "discrepancy:approve")
      );
    case "putaway":
      return (
        hasPerm(perms, "putaway:execute") ||
        hasPerm(perms, "inventory:read") ||
        hasPerm(perms, "po:read") ||
        hasPerm(perms, "receiving:execute")
      );
    case "discrepancies":
      return (
        hasPerm(perms, "discrepancy:create") ||
        hasPerm(perms, "discrepancy:investigate") ||
        hasPerm(perms, "discrepancy:approve") ||
        hasPerm(perms, "receiving:execute") ||
        hasPerm(perms, "po:read")
      );
  }
}

export function canAccessOutboundTab(
  perms: PermissionLookup,
  tab: OutboundTabKey,
): boolean {
  switch (tab) {
    case "so":
      return hasPerm(perms, "so:read");
    case "do":
      return (
        hasPerm(perms, "so:read") ||
        hasPerm(perms, "do:manage") ||
        hasPerm(perms, "picking:execute") ||
        hasPerm(perms, "checking:verify") ||
        hasPerm(perms, "packing:execute") ||
        hasPerm(perms, "dispatch:post")
      );
    case "picking":
      return (
        hasPerm(perms, "picking:execute") ||
        hasPerm(perms, "do:manage") ||
        hasPerm(perms, "so:read")
      );
    case "packing":
      return (
        hasPerm(perms, "checking:verify") ||
        hasPerm(perms, "packing:execute") ||
        hasPerm(perms, "so:read") ||
        hasPerm(perms, "do:manage") ||
        hasPerm(perms, "dispatch:post")
      );
    case "shipments":
      return (
        hasPerm(perms, "dispatch:post") ||
        hasPerm(perms, "so:read") ||
        hasPerm(perms, "do:manage")
      );
  }
}

export function canAccessInventoryTab(
  perms: PermissionLookup,
  tab: InventoryTabKey,
): boolean {
  switch (tab) {
    case "balances":
    case "movements":
      return hasPerm(perms, "inventory:read");
    case "stock-counts":
      return (
        hasPerm(perms, "inventory:read") ||
        hasPerm(perms, "stock_count:execute") ||
        hasPerm(perms, "stock_count:approve")
      );
    case "adjustments":
      return (
        hasPerm(perms, "inventory:read") ||
        hasPerm(perms, "inventory.adjustment:create") ||
        hasPerm(perms, "inventory.adjustment:approve")
      );
    case "transfers":
      return (
        hasPerm(perms, "inventory:read") ||
        hasPerm(perms, "transfer:execute")
      );
    case "returns":
      return (
        hasPerm(perms, "inventory:read") ||
        hasPerm(perms, "return:receive") ||
        hasPerm(perms, "return:manage") ||
        hasPerm(perms, "return:approve")
      );
  }
}

export function canReadPartners(perms: PermissionLookup): boolean {
  return hasPerm(perms, "partner:read") || hasPerm(perms, "master_data:manage");
}

export function canManageLocations(perms: PermissionLookup): boolean {
  return hasPerm(perms, "location:manage") || hasPerm(perms, "warehouse:manage");
}

export function canAccessUserActivityReport(perms: PermissionLookup): boolean {
  return (
    hasPerm(perms, "report:read") &&
    (hasPerm(perms, "audit_log:read") ||
      hasPerm(perms, "stock_count:approve") ||
      hasPerm(perms, "inventory.adjustment:approve") ||
      hasPerm(perms, "discrepancy:approve"))
  );
}

/**
 * Resolves the role-appropriate landing route for Inbound so clicking
 * "Inbound" in the sidebar or dashboard lands directly on the user's primary task.
 */
export function getInboundDefaultHref(perms: PermissionLookup): string | null {
  if (hasPerm(perms, "po:manage") || hasPerm(perms, "po:approve")) {
    if (canAccessInboundTab(perms, "po")) return "/inbound/purchase-orders";
  }
  if (hasPerm(perms, "receiving:execute") || hasPerm(perms, "grn:confirm")) {
    return "/inbound/receiving";
  }
  if (hasPerm(perms, "putaway:execute")) {
    return "/inbound/putaway";
  }
  if (hasPerm(perms, "inbound_delivery:manage")) {
    return "/inbound/deliveries";
  }
  if (
    hasPerm(perms, "discrepancy:investigate") ||
    hasPerm(perms, "discrepancy:approve") ||
    hasPerm(perms, "discrepancy:create")
  ) {
    return "/inbound/discrepancies";
  }

  if (canAccessInboundTab(perms, "po")) return "/inbound/purchase-orders";
  if (canAccessInboundTab(perms, "deliveries")) return "/inbound/deliveries";
  if (canAccessInboundTab(perms, "receiving")) return "/inbound/receiving";
  if (canAccessInboundTab(perms, "putaway")) return "/inbound/putaway";
  if (canAccessInboundTab(perms, "discrepancies")) return "/inbound/discrepancies";
  return null;
}

/**
 * Resolves the role-appropriate landing route for Outbound so clicking
 * "Outbound" in the sidebar or dashboard lands directly on the user's primary task.
 */
export function getOutboundDefaultHref(perms: PermissionLookup): string | null {
  if (hasPerm(perms, "so:manage") || hasPerm(perms, "so:approve")) {
    if (canAccessOutboundTab(perms, "so")) return "/outbound/sales-orders";
  }
  if (hasPerm(perms, "dispatch:post")) {
    return "/outbound/shipments";
  }
  if (hasPerm(perms, "checking:verify") || hasPerm(perms, "packing:execute")) {
    return "/outbound/packing";
  }
  if (hasPerm(perms, "picking:execute")) {
    return "/outbound/picking";
  }
  if (hasPerm(perms, "do:manage")) {
    return "/outbound/delivery-orders";
  }

  if (canAccessOutboundTab(perms, "so")) return "/outbound/sales-orders";
  if (canAccessOutboundTab(perms, "do")) return "/outbound/delivery-orders";
  if (canAccessOutboundTab(perms, "picking")) return "/outbound/picking";
  if (canAccessOutboundTab(perms, "packing")) return "/outbound/packing";
  if (canAccessOutboundTab(perms, "shipments")) return "/outbound/shipments";
  return null;
}

/**
 * Resolves the role-appropriate landing route for Inventory so clicking
 * "Inventory" in the sidebar or dashboard lands directly on the user's primary task.
 */
export function getInventoryDefaultHref(perms: PermissionLookup): string | null {
  if (hasPerm(perms, "stock_count:execute")) {
    return "/inventory/stock-counts";
  }
  if (hasPerm(perms, "transfer:execute")) {
    return "/inventory/transfers";
  }
  if (canAccessInventoryTab(perms, "balances")) {
    return "/inventory";
  }
  if (canAccessInventoryTab(perms, "stock-counts")) {
    return "/inventory/stock-counts";
  }
  if (canAccessInventoryTab(perms, "adjustments")) {
    return "/inventory/adjustments";
  }
  if (canAccessInventoryTab(perms, "transfers")) {
    return "/inventory/transfers";
  }
  if (canAccessInventoryTab(perms, "returns")) {
    return "/inventory/returns";
  }
  return null;
}
