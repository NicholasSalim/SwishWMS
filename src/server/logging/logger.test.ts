import { describe, expect, it } from "vitest";
import { redactSensitiveData, scrubSensitiveString } from "./logger";

describe("logger redaction", () => {
  it("redacts passwords, tokens, cookies, secrets, and authorization keys recursively", () => {
    const input = {
      userId: "emp-1",
      password: "super-secret-password",
      database_url: "postgresql://user:pass@host:5432/db",
      nested: {
        accessToken: "tok_123",
        smtpPass: "smtp_secret",
        authorization: "Bearer xyz",
        cookie: "swish_session=abc",
        safeField: "WH-JKT",
      },
    };

    const redacted = redactSensitiveData(input) as Record<string, unknown>;
    expect(redacted.userId).toBe("emp-1");
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.database_url).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).accessToken).toBe(
      "[REDACTED]",
    );
    expect((redacted.nested as Record<string, unknown>).smtpPass).toBe(
      "[REDACTED]",
    );
    expect((redacted.nested as Record<string, unknown>).authorization).toBe(
      "[REDACTED]",
    );
    expect((redacted.nested as Record<string, unknown>).cookie).toBe(
      "[REDACTED]",
    );
    expect((redacted.nested as Record<string, unknown>).safeField).toBe(
      "WH-JKT",
    );
  });

  it("scrubs inline connection strings and bearer tokens from Error messages", () => {
    const err = new Error(
      "Failed connecting to postgresql://admin:hunter2@db.example.com:5432/wms with Bearer abc.def.ghi",
    );
    const redacted = redactSensitiveData(err) as {
      name: string;
      message: string;
    };
    expect(redacted.name).toBe("Error");
    expect(redacted.message).not.toContain("hunter2");
    expect(redacted.message).not.toContain("abc.def.ghi");
    expect(redacted.message).toContain("postgresql://[REDACTED]@");
    expect(scrubSensitiveString("Bearer secretToken123")).toBe(
      "Bearer [REDACTED]",
    );
    expect(
      scrubSensitiveString(
        "https://wms.example.com/reset-password?token=abc123&lang=id",
      ),
    ).toBe("https://wms.example.com/reset-password?token=[REDACTED]&lang=id");
  });
});
