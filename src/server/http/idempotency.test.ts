import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import {
  hashRequestPayload,
  withIdempotency,
  type IdempotencyDb,
} from "./idempotency";

interface StoredRecord {
  id: string;
  actorId: string;
  action: string;
  key: string;
  requestHash: string;
  statusCode: number | null;
  responseJson: unknown;
  expiresAt: Date;
}

function createFakeDb(): { db: IdempotencyDb; rows: Map<string, StoredRecord> } {
  const rows = new Map<string, StoredRecord>();
  let seq = 1;

  const compositeKey = (actorId: string, action: string, key: string) =>
    `${actorId}::${action}::${key}`;

  const db: IdempotencyDb = {
    idempotencyKey: {
      create: async ({ data }) => {
        const ck = compositeKey(data.actorId, data.action, data.key);
        if (rows.has(ck)) {
          const err = new Error("Unique constraint failed") as Error & {
            code: string;
          };
          err.code = "P2002";
          throw err;
        }
        const record: StoredRecord = {
          id: `idem-${seq++}`,
          ...data,
          statusCode: null,
          responseJson: null,
        };
        rows.set(ck, record);
        return record;
      },
      findUnique: async ({ where }) => {
        const { actorId, action, key } = where.actorId_action_key;
        return rows.get(compositeKey(actorId, action, key)) ?? null;
      },
      update: async ({ where, data }) => {
        for (const rec of rows.values()) {
          if (rec.id === where.id) {
            rec.statusCode = data.statusCode;
            rec.responseJson = data.responseJson;
            return rec;
          }
        }
        throw new Error("Record not found");
      },
      delete: async ({ where }) => {
        for (const [k, rec] of rows.entries()) {
          if (rec.id === where.id) {
            rows.delete(k);
            return rec;
          }
        }
        return null;
      },
      deleteMany: async ({ where }) => {
        for (const [k, rec] of rows.entries()) {
          if (rec.id === where.id) {
            rows.delete(k);
          }
        }
        return { count: 1 };
      },
    },
  };

  return { db, rows };
}

function makeRequest(idempotencyKey?: string) {
  const headers = new Headers();
  if (idempotencyKey !== undefined) {
    headers.set("Idempotency-Key", idempotencyKey);
  }
  return new Request("http://localhost:3000/api/v1/purchase-orders", {
    method: "POST",
    headers,
  });
}

describe("withIdempotency", () => {
  it("runs handler directly when no Idempotency-Key header is present", async () => {
    const { db } = createFakeDb();
    const handler = vi.fn().mockResolvedValue({ status: 201, body: { id: "po-1" } });

    const res1 = await withIdempotency(
      { request: makeRequest(), actorId: "user-1", requestPayload: { a: 1 }, db },
      handler,
    );
    const res2 = await withIdempotency(
      { request: makeRequest(), actorId: "user-1", requestPayload: { a: 1 }, db },
      handler,
    );

    expect(handler).toHaveBeenCalledTimes(2);
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
  });

  it("replays the stored response on duplicate key and executes handler only once", async () => {
    const { db } = createFakeDb();
    const handler = vi
      .fn()
      .mockResolvedValue({ status: 201, body: { purchaseOrder: { id: "po-1" } } });

    const res1 = await withIdempotency(
      {
        request: makeRequest("req-abc-123"),
        actorId: "user-1",
        requestPayload: { supplierId: "sup-1", items: [{ qty: 10 }] },
        db,
      },
      handler,
    );

    const res2 = await withIdempotency(
      {
        request: makeRequest("req-abc-123"),
        actorId: "user-1",
        requestPayload: { items: [{ qty: 10 }], supplierId: "sup-1" },
        db,
      },
      handler,
    );

    expect(handler).toHaveBeenCalledTimes(1);
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(res2.headers.get("X-Idempotent-Replayed")).toBe("true");
    expect(await res1.json()).toEqual({ purchaseOrder: { id: "po-1" } });
    expect(await res2.json()).toEqual({ purchaseOrder: { id: "po-1" } });
  });

  it("rejects with 409 CONFLICT when the same key is reused with a different payload", async () => {
    const { db } = createFakeDb();
    const handler = vi.fn().mockResolvedValue({ status: 201, body: { id: "po-1" } });

    await withIdempotency(
      {
        request: makeRequest("req-conflict-1"),
        actorId: "user-1",
        requestPayload: { qty: 10 },
        db,
      },
      handler,
    );

    await expect(
      withIdempotency(
        {
          request: makeRequest("req-conflict-1"),
          actorId: "user-1",
          requestPayload: { qty: 20 },
          db,
        },
        handler,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("releases the key when the handler throws so the caller can retry", async () => {
    const { db } = createFakeDb();
    const handler = vi
      .fn()
      .mockRejectedValueOnce(new AppError("VALIDATION_ERROR", "Bad input", 400))
      .mockResolvedValueOnce({ status: 201, body: { id: "po-2" } });

    await expect(
      withIdempotency(
        {
          request: makeRequest("req-retry-1"),
          actorId: "user-1",
          requestPayload: { qty: 0 },
          db,
        },
        handler,
      ),
    ).rejects.toThrow("Bad input");

    const res = await withIdempotency(
      {
        request: makeRequest("req-retry-1"),
        actorId: "user-1",
        requestPayload: { qty: 5 },
        db,
      },
      handler,
    );

    expect(handler).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "po-2" });
  });

  it("replays response when a concurrent duplicate arrives while the first request is in flight", async () => {
    const { db } = createFakeDb();
    const handler = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 40));
      return { status: 201, body: { id: "po-concurrent" } };
    });

    const [res1, res2] = await Promise.all([
      withIdempotency(
        {
          request: makeRequest("req-race-1"),
          actorId: "user-1",
          requestPayload: { a: 1 },
          db,
          pollIntervalMs: 20,
        },
        handler,
      ),
      withIdempotency(
        {
          request: makeRequest("req-race-1"),
          actorId: "user-1",
          requestPayload: { a: 1 },
          db,
          pollIntervalMs: 20,
        },
        handler,
      ),
    ]);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(await res1.json()).toEqual({ id: "po-concurrent" });
    expect(await res2.json()).toEqual({ id: "po-concurrent" });
  });

  it("produces deterministic hashes regardless of object key order", () => {
    expect(hashRequestPayload({ b: 2, a: 1 })).toBe(
      hashRequestPayload({ a: 1, b: 2 }),
    );
  });
});
