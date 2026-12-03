import { describe, expect, it, vi } from "vitest";
import { redactSensitiveData, writeAuditLog } from "./audit";

describe("audit logging and sensitive data redaction", () => {
  it("recursively redacts passwords, tokens, and secrets while preserving Dates", () => {
    const createdAt = new Date("2026-12-02T10:00:00.000Z");
    const sanitized = redactSensitiveData({
      email: "user@example.com",
      createdAt,
      password: "SuperSecretPassword1!",
      nested: {
        tokenHash: "abc123",
        smtpPass: "brevo-secret",
        safeField: "WH01",
      },
      items: [{ rawToken: "xyz", qty: 5 }],
    });

    expect(sanitized).toEqual({
      email: "user@example.com",
      createdAt: "2026-12-02T10:00:00.000Z",
      password: "[REDACTED]",
      nested: {
        tokenHash: "[REDACTED]",
        smtpPass: "[REDACTED]",
        safeField: "WH01",
      },
      items: [{ rawToken: "[REDACTED]", qty: 5 }],
    });
  });

  it("writes redacted payloads to the database client", async () => {
    const create = vi.fn().mockResolvedValue({ id: "audit-1" });
    await writeAuditLog(
      {
        actorId: "user-1",
        action: "PASSWORD_CHANGED",
        entityType: "User",
        entityId: "user-1",
        after: { email: "a@b.com", passwordHash: "$argon2id$secret" },
      },
      { auditLog: { create } } as never,
    );

    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0]?.[0] as {
      data: { afterJson: Record<string, unknown> };
    };
    expect(arg.data.afterJson).toEqual({
      email: "a@b.com",
      passwordHash: "[REDACTED]",
    });
  });
});
