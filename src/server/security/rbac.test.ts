import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { INITIAL_ROLES, PERMISSION_CATALOG } from "./permissions";
import {
  assertAuthorized,
  assertSeparationOfDuties,
  type AuthenticatedActor,
} from "./rbac";

function makeActor(overrides?: Partial<AuthenticatedActor>): AuthenticatedActor {
  return {
    userId: "user-1",
    employeeCode: "EMP-0001",
    email: "ops@example.com",
    fullName: "Operator Gudang",
    mustChangePassword: false,
    roles: ["WAREHOUSE_OPERATOR"],
    permissions: new Set(["dashboard:read", "picking:execute"]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("RBAC and separation of duties", () => {
  it("throws 401 UNAUTHORIZED when actor is missing", () => {
    expect(() =>
      assertAuthorized(null, { permission: "dashboard:read" }),
    ).toThrow(AppError);

    try {
      assertAuthorized(null, { permission: "dashboard:read" });
    } catch (err) {
      expect((err as AppError).statusCode).toBe(401);
    }
  });

  it("throws 403 FORBIDDEN when permission is missing", () => {
    const actor = makeActor();
    try {
      assertAuthorized(actor, { permission: "inventory.adjustment:approve" });
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect((err as AppError).statusCode).toBe(403);
    }
  });

  it("throws 403 FORBIDDEN when warehouse is outside actor scope", () => {
    const actor = makeActor({ warehouseIds: new Set(["wh-1"]) });
    try {
      assertAuthorized(actor, {
        permission: "picking:execute",
        warehouseId: "wh-2",
      });
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect((err as AppError).statusCode).toBe(403);
    }
  });

  it("allows action when permission and warehouse scope match", () => {
    const actor = makeActor();
    expect(() =>
      assertAuthorized(actor, {
        permission: "picking:execute",
        warehouseId: "wh-1",
      }),
    ).not.toThrow();
  });

  it("enforces separation of duties against self-approval", () => {
    expect(() =>
      assertSeparationOfDuties("user-1", "user-1", "penyesuaian stok"),
    ).toThrow(AppError);

    expect(() =>
      assertSeparationOfDuties("manager-2", "user-1", "penyesuaian stok"),
    ).not.toThrow();
  });

  it("seeds all 8 initial roles without any direct balance-edit permission", () => {
    expect(INITIAL_ROLES).toHaveLength(8);
    const allKeys = PERMISSION_CATALOG.map((p) => p.key);
    expect(allKeys.some((k) => k.includes("balance:edit"))).toBe(false);

    const controller = INITIAL_ROLES.find(
      (r) => r.code === "INVENTORY_CONTROLLER",
    );
    expect(controller?.permissions).toContain("inventory.adjustment:create");
    expect(controller?.permissions).not.toContain(
      "inventory.adjustment:approve",
    );
  });
});
