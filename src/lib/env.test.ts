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

  it("enforces https APP_URL and TLS DATABASE_URL in production runtime", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      CI: "",
      APP_URL: "http://wms.example.com",
      DATABASE_URL: "postgresql://user:pass@db.supabase.co:6543/postgres",
    };

    expect(() => getServerEnv()).toThrow(/APP_URL.*https:\/\/.*DATABASE_URL.*TLS/i);

    resetServerEnvCacheForTests();
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      CI: "",
      APP_URL: "https://swishwms.netlify.app",
      DATABASE_URL:
        "postgresql://user:pass@db.supabase.co:6543/postgres?sslmode=require&pgbouncer=true",
    };
    expect(getServerEnv().APP_URL).toBe("https://swishwms.netlify.app");
  });
});
