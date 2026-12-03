import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/server/security/rbac";
import { listAuditLogs } from "./audit.service";

describe("audit.service", () => {
  it("rejects actors without audit_log:read permission (403)", async () => {
    const operator: AuthenticatedActor = {
      userId: "op-1",
      employeeCode: "EMP-0002",
      email: "op@company.co.id",
      fullName: "Operator",
      mustChangePassword: false,
      roles: ["WAREHOUSE_OPERATOR"],
      permissions: new Set(["dashboard:read"]),
      warehouseIds: new Set(["wh-1"]),
    };

    await expect(
      listAuditLogs(operator, { page: 1, pageSize: 25 }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns paginated serialized audit logs for SYSTEM_ADMIN", async () => {
    const admin: AuthenticatedActor = {
      userId: "admin-1",
      employeeCode: "EMP-0001",
      email: "admin@company.co.id",
      fullName: "Admin",
      mustChangePassword: false,
      roles: ["SYSTEM_ADMIN"],
      permissions: new Set(["audit_log:read"]),
      warehouseIds: new Set(["wh-1"]),
    };

    const findMany = vi.fn().mockResolvedValue([
      {
        id: "log-1",
        action: "LOGIN_SUCCESS",
        entityType: "Session",
        entityId: "sess-1",
        ipAddress: "127.0.0.1",
        createdAt: new Date("2026-12-02T10:00:00.000Z"),
        actor: {
          employeeCode: "EMP-0001",
          fullName: "Admin",
          email: "admin@company.co.id",
        },
        warehouse: null,
        beforeJson: null,
        afterJson: null,
        metadataJson: null,
      },
    ]);
    const count = vi.fn().mockResolvedValue(60);

    const result = await listAuditLogs(
      admin,
      { page: 2, pageSize: 25 },
      { auditLog: { findMany, count } } as never,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 25, take: 25 }),
    );
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0]?.action).toBe("LOGIN_SUCCESS");
    expect(result.logs[0]?.createdAt).toBe("2026-12-02T10:00:00.000Z");
    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 25,
      total: 60,
      totalPages: 3,
    });
  });
});
