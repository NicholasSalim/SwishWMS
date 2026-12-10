import { NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { rateLimitedError } from "@/lib/errors";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
} from "./route";

describe("http/route security & error handling", () => {
  it("enforces same-origin CSRF protection when Origin header is present", () => {
    const sameOriginReq = new Request("https://wms.example.com/api/v1/test", {
      headers: {
        origin: "https://wms.example.com",
        host: "wms.example.com",
      },
    });
    expect(() => assertSameOrigin(sameOriginReq)).not.toThrow();

    const crossOriginReq = new Request("https://wms.example.com/api/v1/test", {
      headers: {
        origin: "https://evil.example.net",
        host: "wms.example.com",
      },
    });
    expect(() => assertSameOrigin(crossOriginReq)).toThrow();

    const crossSiteFetchReq = new Request("https://wms.example.com/api/v1/test", {
      headers: {
        "sec-fetch-site": "cross-site",
        host: "wms.example.com",
      },
    });
    expect(() => assertSameOrigin(crossSiteFetchReq)).toThrow();

    const crossRefererReq = new Request("https://wms.example.com/api/v1/test", {
      headers: {
        referer: "https://evil.example.net/phish",
        host: "wms.example.com",
      },
    });
    expect(() => assertSameOrigin(crossRefererReq)).toThrow();
  });

  it("rejects oversized JSON payloads with 413", async () => {
    const schema = z.object({ data: z.string() });
    const req = new Request("https://wms.example.com/api/v1/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: "x".repeat(200) }),
    });
    await expect(parseJsonBody(req, schema, 64)).rejects.toMatchObject({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
  });

  it("sets Retry-After header on 429 rate-limited responses", async () => {
    const res = await handleApiRoute(async () => {
      throw rateLimitedError("Too many requests", 42);
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
  });

  it("rejects malformed or traversal route IDs", () => {
    expect(parseRouteId("clx_123-abc")).toBe("clx_123-abc");
    expect(() => parseRouteId("../etc/passwd")).toThrow();
    expect(() => parseRouteId("id; DROP TABLE users;")).toThrow();
    expect(() => parseRouteId("")).toThrow();
  });

  it("extracts first client IP from x-forwarded-for", () => {
    const req = new Request("https://wms.example.com/api/v1/test", {
      headers: {
        "x-forwarded-for": "203.0.113.5, 10.0.0.1",
        "user-agent": "SwishTest/1.0",
      },
    });
    expect(extractRequestMeta(req)).toEqual({
      ipAddress: "203.0.113.5",
      userAgent: "SwishTest/1.0",
    });
  });

  it("attaches X-Request-Id and masks unexpected 500 error details", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const okRes = await handleApiRoute(async () =>
        NextResponse.json({ ok: true }),
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("X-Request-Id")).toBeTruthy();

      const errRes = await handleApiRoute(async () => {
        throw new Error("Sensitive SQL connection string leaked");
      });
      expect(errRes.status).toBe(500);
      expect(errRes.headers.get("X-Request-Id")).toBeTruthy();
      const body = (await errRes.json()) as {
        error: { code: string; message: string };
      };
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.message).not.toContain("SQL");
    } finally {
      errSpy.mockRestore();
    }
  });
});
