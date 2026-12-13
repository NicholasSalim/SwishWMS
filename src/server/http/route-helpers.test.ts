import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { NextResponse } from "next/server";

const mockCookiesGet = vi.fn();
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: mockCookiesGet,
    set: vi.fn(),
  })),
}));

const mockValidateSessionToken = vi.fn();
vi.mock("@/server/security/session", () => ({
  SESSION_COOKIE_NAME: "swish_session",
  buildSessionCookieOptions: vi.fn(() => ({})),
  validateSessionToken: (...args: unknown[]) => mockValidateSessionToken(...args),
}));

const mockWithIdempotency = vi.fn();
vi.mock("@/server/http/idempotency", () => ({
  withIdempotency: (...args: unknown[]) => mockWithIdempotency(...args),
}));

import {
  handleAuthGet,
  handleAuthMutation,
  handleIdempotentPost,
  parseSearchParams,
} from "./route";

const fakeSession = {
  sessionId: "sess-1",
  actor: {
    userId: "user-1",
    employeeCode: "EMP-001",
    email: "admin@example.com",
    fullName: "Admin",
    mustChangePassword: false,
    roles: ["SUPER_ADMIN"],
    permissions: new Set(["po:read", "po:manage"]),
    warehouseIds: new Set(["wh-1"]),
  },
};

describe("http/route refactored helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookiesGet.mockReturnValue({ value: "valid-token" });
    mockValidateSessionToken.mockResolvedValue(fakeSession);
    mockWithIdempotency.mockImplementation(
      async (_opts: unknown, handler: () => Promise<{ status: number; body: unknown }>) => {
        const res = await handler();
        return NextResponse.json(res.body, { status: res.status });
      },
    );
  });

  describe("parseSearchParams", () => {
    const schema = z.object({
      status: z.enum(["OPEN", "CLOSED"]).optional(),
      page: z.coerce.number().int().min(1).default(1),
    });

    it("ignores whitespace-only params and coerces valid values", () => {
      const req = new Request(
        "https://wms.example.com/api/v1/test?status=%20%20&page=3",
      );
      expect(parseSearchParams(req, schema)).toEqual({ page: 3 });
    });

    it("throws Zod issue message by default on invalid params", () => {
      const req = new Request(
        "https://wms.example.com/api/v1/test?status=INVALID",
      );
      expect(() => parseSearchParams(req, schema)).toThrow();
    });

    it("throws exact fixedMessage when configured", () => {
      const req = new Request(
        "https://wms.example.com/api/v1/test?status=INVALID",
      );
      expect(() =>
        parseSearchParams(req, schema, {
          fixedMessage: "Parameter pencarian pelanggan tidak valid.",
        }),
      ).toThrow("Parameter pencarian pelanggan tidak valid.");
    });

    it("falls back to fallbackMessage when schema error has no issue message", () => {
      const req = new Request("https://wms.example.com/api/v1/test?x=bad");
      const silentFailSchema = {
        safeParse: () => ({ success: false as const, error: { issues: [{}] } }),
      };
      expect(() =>
        parseSearchParams(req, silentFailSchema, "Pesan fallback kustom."),
      ).toThrow("Pesan fallback kustom.");
      expect(() =>
        parseSearchParams(req, silentFailSchema, {
          fallbackMessage: "Pesan fallback objek.",
        }),
      ).toThrow("Pesan fallback objek.");
    });
  });

  describe("handleAuthGet", () => {
    it("returns 401 when unauthenticated", async () => {
      mockValidateSessionToken.mockResolvedValue(null);
      const res = await handleAuthGet(async () => ({ ok: true }));
      expect(res.status).toBe(401);
      expect(res.headers.get("X-Request-Id")).toBeTruthy();
    });

    it("passes actor and returns JSON response when authenticated", async () => {
      const res = await handleAuthGet(async (actor) => ({
        userId: actor.userId,
      }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ userId: "user-1" });
    });
  });

  describe("handleIdempotentPost", () => {
    const bodySchema = z.object({ name: z.string().min(1) });

    it("rejects cross-origin requests before invoking handler", async () => {
      const req = new Request("https://wms.example.com/api/v1/items", {
        method: "POST",
        headers: {
          host: "wms.example.com",
          origin: "https://evil.example.net",
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: "Box" }),
      });
      const handler = vi.fn();
      const res = await handleIdempotentPost(req, { schema: bodySchema }, handler);
      expect(res.status).toBe(400);
      expect(handler).not.toHaveBeenCalled();
    });

    it("parses id, validates body, and wraps execution in withIdempotency", async () => {
      const req = new Request("https://wms.example.com/api/v1/items/item-1", {
        method: "POST",
        headers: {
          host: "wms.example.com",
          origin: "https://wms.example.com",
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: "Box" }),
      });
      const res = await handleIdempotentPost(
        req,
        { context: { params: Promise.resolve({ id: "item-1" }) }, schema: bodySchema },
        async ({ actor, id, body }) => ({
          status: 201,
          body: { actorId: actor.userId, id, name: body.name },
        }),
      );
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({
        actorId: "user-1",
        id: "item-1",
        name: "Box",
      });
      expect(mockWithIdempotency).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: "user-1",
          requestPayload: { name: "Box" },
        }),
        expect.any(Function),
      );
    });

    it("uses { id } as idempotency payload for bodyless action routes", async () => {
      const req = new Request("https://wms.example.com/api/v1/items/po-9/approve", {
        method: "POST",
        headers: { host: "wms.example.com", origin: "https://wms.example.com" },
      });
      const res = await handleIdempotentPost(
        req,
        { context: { params: Promise.resolve({ id: "po-9" }) } },
        async ({ id }) => ({ status: 200, body: { approved: id } }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ approved: "po-9" });
      expect(mockWithIdempotency).toHaveBeenCalledWith(
        expect.objectContaining({ requestPayload: { id: "po-9" } }),
        expect.any(Function),
      );
    });

    it("accepts an empty body when allowEmpty is true", async () => {
      const optionalSchema = z.object({
        allowPartial: z.boolean().optional().default(false),
      });
      const req = new Request("https://wms.example.com/api/v1/sales-orders/so-1/approve", {
        method: "POST",
        headers: { host: "wms.example.com", origin: "https://wms.example.com" },
        body: "",
      });
      const res = await handleIdempotentPost(
        req,
        {
          context: { params: Promise.resolve({ id: "so-1" }) },
          schema: optionalSchema,
          allowEmpty: true,
        },
        async ({ id, body }) => ({
          status: 200,
          body: { id, allowPartial: body.allowPartial },
        }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ id: "so-1", allowPartial: false });
      expect(mockWithIdempotency).toHaveBeenCalledWith(
        expect.objectContaining({ requestPayload: { allowPartial: false } }),
        expect.any(Function),
      );
    });

    it("passes null requestPayload when neither schema nor context is provided", async () => {
      const req = new Request("https://wms.example.com/api/v1/items/sync", {
        method: "POST",
        headers: { host: "wms.example.com", origin: "https://wms.example.com" },
      });
      const res = await handleIdempotentPost(req, {}, async () => ({
        status: 200,
        body: { synced: true },
      }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ synced: true });
      expect(mockWithIdempotency).toHaveBeenCalledWith(
        expect.objectContaining({ requestPayload: null }),
        expect.any(Function),
      );
    });

    it("translates error and success messages to English when swish_locale=en cookie is set", async () => {
      mockCookiesGet.mockImplementation((name: string) =>
        name === "swish_locale" ? { value: "en" } : { value: "valid-token" },
      );
      const req = new Request("https://wms.example.com/api/v1/warehouses", {
        method: "POST",
        headers: {
          host: "wms.example.com",
          origin: "https://wms.example.com",
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: "WH" }),
      });

      const okRes = await handleIdempotentPost(
        req,
        { schema: z.object({ name: z.string() }) },
        async () => ({ status: 201, body: { message: "Gudang berhasil dibuat." } }),
      );
      expect(okRes.status).toBe(201);
      expect(await okRes.json()).toEqual({
        message: "Warehouse created successfully.",
      });

      const badReq = new Request("https://wms.example.com/api/v1/purchase-orders", {
        method: "POST",
        headers: {
          host: "wms.example.com",
          origin: "https://wms.example.com",
          "content-type": "application/json",
        },
        body: JSON.stringify({ items: [] }),
      });
      const errRes = await handleIdempotentPost(
        badReq,
        {
          schema: z.object({
            items: z
              .array(z.string())
              .min(1, "Purchase Order minimal harus memiliki 1 baris produk."),
          }),
        },
        async () => ({ status: 201, body: {} }),
      );
      expect(errRes.status).toBe(400);
      const errJson = (await errRes.json()) as { error: { message: string } };
      expect(errJson.error.message).toBe(
        "Purchase Order must have at least 1 product line.",
      );
    });
  });

  describe("handleAuthMutation", () => {
    it("validates route id and body and returns JSON response", async () => {
      const req = new Request("https://wms.example.com/api/v1/items/item-2", {
        method: "PATCH",
        headers: {
          host: "wms.example.com",
          origin: "https://wms.example.com",
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: "Updated" }),
      });
      const res = await handleAuthMutation(
        req,
        {
          context: { params: Promise.resolve({ id: "item-2" }) },
          schema: z.object({ name: z.string() }),
        },
        async ({ session, id, body }) => ({
          sessionId: session.sessionId,
          id,
          name: body.name,
        }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        sessionId: "sess-1",
        id: "item-2",
        name: "Updated",
      });
    });
  });
});
