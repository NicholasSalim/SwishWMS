import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetServerEnvCacheForTests } from "@/lib/env";
import {
  ConsoleEmailService,
  getEmailService,
  InMemoryEmailService,
  setEmailServiceForTests,
} from "./email";

describe("EmailService", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetServerEnvCacheForTests();
    setEmailServiceForTests(null);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetServerEnvCacheForTests();
    setEmailServiceForTests(null);
  });

  it("uses InMemoryEmailService in test when SMTP_HOST is empty", async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/swish_wms",
      SMTP_HOST: "",
    };

    const service = getEmailService();
    expect(service).toBeInstanceOf(InMemoryEmailService);

    await service.send({
      to: "employee@example.com",
      subject: "Aktivasi Akun",
      text: "Silakan aktivasi akun Anda.",
    });

    expect((service as InMemoryEmailService).sent).toHaveLength(1);
    expect((service as InMemoryEmailService).sent[0]?.to).toBe(
      "employee@example.com",
    );
  });

  it("uses ConsoleEmailService in development when SMTP_HOST is empty", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/swish_wms",
      SMTP_HOST: "",
    };

    expect(getEmailService()).toBeInstanceOf(ConsoleEmailService);
  });

  it("throws in production when SMTP_HOST is not configured", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      APP_URL: "https://wms.example.com",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/swish_wms",
      SMTP_HOST: "",
    };

    expect(() => getEmailService()).toThrow(/SMTP_HOST/);
  });
});
