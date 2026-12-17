import { describe, expect, it } from "vitest";
import { INITIAL_ROLES, type RoleCode } from "@/server/security/permissions";
import {
  canAccessInboundTab,
  canAccessInventoryTab,
  canAccessOutboundTab,
  canAccessUserActivityReport,
  canManageLocations,
  canReadPartners,
  getInboundDefaultHref,
  getInventoryDefaultHref,
  getOutboundDefaultHref,
  type InboundTabKey,
  type InventoryTabKey,
  type OutboundTabKey,
} from "./navigation-access";

function permsFor(code: RoleCode) {
  const role = INITIAL_ROLES.find((r) => r.code === code);
  if (!role) throw new Error(`Missing role ${code}`);
  return new Set(role.permissions);
}

const INBOUND_HREF_TO_TAB: Record<string, InboundTabKey> = {
  "/inbound/purchase-orders": "po",
  "/inbound/deliveries": "deliveries",
  "/inbound/receiving": "receiving",
  "/inbound/putaway": "putaway",
  "/inbound/discrepancies": "discrepancies",
};

const OUTBOUND_HREF_TO_TAB: Record<string, OutboundTabKey> = {
  "/outbound/sales-orders": "so",
  "/outbound/delivery-orders": "do",
  "/outbound/picking": "picking",
  "/outbound/packing": "packing",
  "/outbound/shipments": "shipments",
};

const INVENTORY_HREF_TO_TAB: Record<string, InventoryTabKey> = {
  "/inventory": "balances",
  "/inventory/movements": "movements",
  "/inventory/stock-counts": "stock-counts",
  "/inventory/adjustments": "adjustments",
  "/inventory/transfers": "transfers",
  "/inventory/returns": "returns",
};

describe("navigation-access", () => {
  it("resolves every seeded role's default landing pages to accessible tabs", () => {
    for (const role of INITIAL_ROLES) {
      const perms = new Set(role.permissions);

      const inboundHref = getInboundDefaultHref(perms);
      if (inboundHref) {
        expect(
          canAccessInboundTab(perms, INBOUND_HREF_TO_TAB[inboundHref]!),
        ).toBe(true);
      }

      const outboundHref = getOutboundDefaultHref(perms);
      if (outboundHref) {
        expect(
          canAccessOutboundTab(perms, OUTBOUND_HREF_TO_TAB[outboundHref]!),
        ).toBe(true);
      }

      const inventoryHref = getInventoryDefaultHref(perms);
      if (inventoryHref) {
        expect(
          canAccessInventoryTab(perms, INVENTORY_HREF_TO_TAB[inventoryHref]!),
        ).toBe(true);
      }
    }
  });

  it("lands operational roles directly on their primary task pages", () => {
    expect(getInboundDefaultHref(permsFor("SYSTEM_ADMIN"))).toBeNull();
    expect(getOutboundDefaultHref(permsFor("SYSTEM_ADMIN"))).toBeNull();
    expect(getInventoryDefaultHref(permsFor("SYSTEM_ADMIN"))).toBeNull();

    expect(getInboundDefaultHref(permsFor("WAREHOUSE_MANAGER"))).toBe(
      "/inbound/purchase-orders",
    );
    expect(getOutboundDefaultHref(permsFor("WAREHOUSE_MANAGER"))).toBe(
      "/outbound/sales-orders",
    );
    expect(getInventoryDefaultHref(permsFor("WAREHOUSE_MANAGER"))).toBe(
      "/inventory",
    );

    expect(getInboundDefaultHref(permsFor("WAREHOUSE_ADMIN"))).toBe(
      "/inbound/purchase-orders",
    );
    expect(getOutboundDefaultHref(permsFor("WAREHOUSE_ADMIN"))).toBe(
      "/outbound/sales-orders",
    );
    expect(getInventoryDefaultHref(permsFor("WAREHOUSE_ADMIN"))).toBe(
      "/inventory",
    );

    expect(getInboundDefaultHref(permsFor("RECEIVING_STAFF"))).toBe(
      "/inbound/receiving",
    );
    expect(getOutboundDefaultHref(permsFor("RECEIVING_STAFF"))).toBeNull();
    expect(getInventoryDefaultHref(permsFor("RECEIVING_STAFF"))).toBe(
      "/inventory/returns",
    );

    expect(getInboundDefaultHref(permsFor("WAREHOUSE_OPERATOR"))).toBe(
      "/inbound/putaway",
    );
    expect(getOutboundDefaultHref(permsFor("WAREHOUSE_OPERATOR"))).toBe(
      "/outbound/picking",
    );
    expect(getInventoryDefaultHref(permsFor("WAREHOUSE_OPERATOR"))).toBe(
      "/inventory/transfers",
    );

    expect(getInboundDefaultHref(permsFor("CHECKER_PACKER"))).toBeNull();
    expect(getOutboundDefaultHref(permsFor("CHECKER_PACKER"))).toBe(
      "/outbound/packing",
    );
    expect(getInventoryDefaultHref(permsFor("CHECKER_PACKER"))).toBeNull();

    expect(getInboundDefaultHref(permsFor("INVENTORY_CONTROLLER"))).toBe(
      "/inbound/discrepancies",
    );
    expect(getOutboundDefaultHref(permsFor("INVENTORY_CONTROLLER"))).toBeNull();
    expect(getInventoryDefaultHref(permsFor("INVENTORY_CONTROLLER"))).toBe(
      "/inventory/stock-counts",
    );

    expect(getInboundDefaultHref(permsFor("DISPATCH_OFFICER"))).toBeNull();
    expect(getOutboundDefaultHref(permsFor("DISPATCH_OFFICER"))).toBe(
      "/outbound/shipments",
    );
    expect(getInventoryDefaultHref(permsFor("DISPATCH_OFFICER"))).toBeNull();
  });

  it("enforces industry-standard visibility for priced docs, partners, locations, and reports", () => {
    // Priced PO/SO hidden from floor roles
    expect(canAccessInboundTab(permsFor("RECEIVING_STAFF"), "po")).toBe(false);
    expect(canAccessInboundTab(permsFor("RECEIVING_STAFF"), "deliveries")).toBe(
      true,
    );
    expect(canAccessOutboundTab(permsFor("CHECKER_PACKER"), "so")).toBe(false);
    expect(canAccessOutboundTab(permsFor("CHECKER_PACKER"), "packing")).toBe(
      true,
    );
    expect(canAccessOutboundTab(permsFor("DISPATCH_OFFICER"), "so")).toBe(
      false,
    );
    expect(
      canAccessOutboundTab(permsFor("DISPATCH_OFFICER"), "shipments"),
    ).toBe(true);

    // Suppliers & Customers restricted from floor roles
    expect(canReadPartners(permsFor("SYSTEM_ADMIN"))).toBe(true);
    expect(canReadPartners(permsFor("WAREHOUSE_MANAGER"))).toBe(true);
    expect(canReadPartners(permsFor("WAREHOUSE_ADMIN"))).toBe(true);
    expect(canReadPartners(permsFor("INVENTORY_CONTROLLER"))).toBe(true);
    expect(canReadPartners(permsFor("RECEIVING_STAFF"))).toBe(false);
    expect(canReadPartners(permsFor("WAREHOUSE_OPERATOR"))).toBe(false);
    expect(canReadPartners(permsFor("CHECKER_PACKER"))).toBe(false);
    expect(canReadPartners(permsFor("DISPATCH_OFFICER"))).toBe(false);

    // Location management granted to WAREHOUSE_MANAGER and SYSTEM_ADMIN
    expect(canManageLocations(permsFor("SYSTEM_ADMIN"))).toBe(true);
    expect(canManageLocations(permsFor("WAREHOUSE_MANAGER"))).toBe(true);
    expect(canManageLocations(permsFor("WAREHOUSE_ADMIN"))).toBe(false);

    // User Activity report restricted to managers
    expect(canAccessUserActivityReport(permsFor("WAREHOUSE_MANAGER"))).toBe(
      true,
    );
    expect(canAccessUserActivityReport(permsFor("WAREHOUSE_ADMIN"))).toBe(
      false,
    );
    expect(canAccessUserActivityReport(permsFor("INVENTORY_CONTROLLER"))).toBe(
      false,
    );

    // WAREHOUSE_ADMIN has read-only discrepancy visibility
    expect(
      canAccessInboundTab(permsFor("WAREHOUSE_ADMIN"), "discrepancies"),
    ).toBe(true);

    // WAREHOUSE_OPERATOR sees only Balances, Movements, and Transfers under Inventory
    const operator = permsFor("WAREHOUSE_OPERATOR");
    expect(canAccessInventoryTab(operator, "balances")).toBe(true);
    expect(canAccessInventoryTab(operator, "movements")).toBe(true);
    expect(canAccessInventoryTab(operator, "transfers")).toBe(true);
    expect(canAccessInventoryTab(operator, "stock-counts")).toBe(false);
    expect(canAccessInventoryTab(operator, "adjustments")).toBe(false);
    expect(canAccessInventoryTab(operator, "returns")).toBe(false);
  });

  it("handles custom roles without inventory:read cleanly", () => {
    const customReturnOnly = new Set(["return:receive"] as const);
    expect(getInventoryDefaultHref(customReturnOnly)).toBe(
      "/inventory/returns",
    );
    expect(canAccessInventoryTab(customReturnOnly, "balances")).toBe(false);
    expect(canAccessInventoryTab(customReturnOnly, "returns")).toBe(true);
  });
});
