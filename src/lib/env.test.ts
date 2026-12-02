import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getServerEnv, resetServerEnvCacheForTests } from "./env";

describe("getServerEnv", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetServerEnvCacheForTests();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetServerEnvCacheForTests();
  });

  it("parses valid server environment with defaults", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/swish_wms",
    };

    const env = getServerEnv();
    expect(env.DEFAULT_TIMEZONE).toBe("Asia/Jakarta");
    expect(env.SESSION_INACTIVITY_HOURS).toBe(8);
    expect(env.SESSION_MAX_LIFETIME_HOURS).toBe(24);
    expect(env.SMTP_PORT).toBe(587);
  });

  it("throws a clear error when DATABASE_URL is missing", () => {
    process.env = { ...originalEnv };
    delete process.env.DATABASE_URL;

    expect(() => getServerEnv()).toThrow(/DATABASE_URL/);
  });
});
