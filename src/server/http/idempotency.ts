import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { conflictError, validationError } from "@/lib/errors";
import { prisma } from "@/server/db/prisma";

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_KEY_LENGTH = 128;
const IN_FLIGHT_POLL_ATTEMPTS = 4;
const IN_FLIGHT_POLL_INTERVAL_MS = 150;

export interface IdempotentResult<T = unknown> {
  status: number;
  body: T;
}

interface IdempotencyRecord {
  id: string;
  actorId: string;
  action: string;
  key: string;
  requestHash: string;
  statusCode: number | null;
  responseJson: unknown;
  expiresAt: Date;
}

export interface IdempotencyDb {
  idempotencyKey: {
    create: (args: {
      data: {
        actorId: string;
        action: string;
        key: string;
        requestHash: string;
        expiresAt: Date;
      };
    }) => Promise<IdempotencyRecord>;
    findUnique: (args: {
      where: {
        actorId_action_key: {
          actorId: string;
          action: string;
          key: string;
        };
      };
    }) => Promise<IdempotencyRecord | null>;
    update: (args: {
      where: { id: string };
      data: {
        statusCode: number;
        responseJson: Prisma.InputJsonValue;
      };
    }) => Promise<unknown>;
    delete: (args: { where: { id: string } }) => Promise<unknown>;
    deleteMany: (args: {
      where: { id?: string; expiresAt?: { lt: Date } };
    }) => Promise<unknown>;
  };
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(",")}}`;
}

export function hashRequestPayload(payload: unknown): string {
  return createHash("sha256")
    .update(stableStringify(payload ?? null))
    .digest("hex");
}

function extractIdempotencyKey(request: Request): string | null {
  const raw = request.headers.get("idempotency-key");
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_KEY_LENGTH || !/^[a-zA-Z0-9._:-]+$/.test(trimmed)) {
    throw validationError("Header Idempotency-Key tidak valid.");
  }
  return trimmed;
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

/**
 * Enforces server-side HTTP idempotency using the `Idempotency-Key` request header
 * backed by the `idempotency_keys` table.
 *
 * - If no `Idempotency-Key` header is sent, runs `handler` directly.
 * - If a key is sent for the first time, reserves `(actorId, action, key)`, executes
 *   `handler`, stores `{ statusCode, responseJson }`, and returns the response.
 * - If the same key is sent again with the same payload, replays the stored response
 *   without re-executing `handler`.
 * - If the same key is reused with a different payload, returns HTTP 409 Conflict.
 * - If `handler` throws an error, releases the reserved key so the caller can retry.
 */
export async function withIdempotency<T>(
  options: {
    request: Request;
    actorId: string;
    action?: string;
    requestPayload?: unknown;
    ttlMs?: number;
    db?: IdempotencyDb;
    pollIntervalMs?: number;
  },
  handler: () => Promise<IdempotentResult<T>>,
): Promise<NextResponse> {
  const key = extractIdempotencyKey(options.request);
  if (!key) {
    const result = await handler();
    return NextResponse.json(result.body, { status: result.status });
  }

  const db = options.db ?? (prisma as unknown as IdempotencyDb);
  const action =
    options.action ??
    `${options.request.method.toUpperCase()} ${new URL(options.request.url).pathname}`;
  const requestHash = hashRequestPayload(options.requestPayload);
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const pollIntervalMs = options.pollIntervalMs ?? IN_FLIGHT_POLL_INTERVAL_MS;

  if (
    process.env.NODE_ENV !== "test" &&
    Math.random() < 0.02 &&
    typeof db.idempotencyKey.deleteMany === "function"
  ) {
    try {
      await db.idempotencyKey.deleteMany({
        where: { expiresAt: { lt: new Date() } },
      });
    } catch {
      // Non-fatal probabilistic cleanup of expired idempotency keys.
    }
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    let record: IdempotencyRecord;
    try {
      record = await db.idempotencyKey.create({
        data: {
          actorId: options.actorId,
          action,
          key,
          requestHash,
          expiresAt: new Date(Date.now() + ttlMs),
        },
      });
    } catch (err) {
      if (!isUniqueConstraintError(err)) {
        throw err;
      }

      let existing = await db.idempotencyKey.findUnique({
        where: {
          actorId_action_key: {
            actorId: options.actorId,
            action,
            key,
          },
        },
      });

      if (!existing) {
        continue;
      }

      if (existing.expiresAt.getTime() <= Date.now()) {
        await db.idempotencyKey.deleteMany({ where: { id: existing.id } });
        continue;
      }

      if (existing.requestHash !== requestHash) {
        throw conflictError(
          "Idempotency-Key sudah digunakan untuk data permintaan yang berbeda.",
        );
      }

      if (existing.statusCode !== null && existing.responseJson !== null) {
        return NextResponse.json(existing.responseJson, {
          status: existing.statusCode,
          headers: { "X-Idempotent-Replayed": "true" },
        });
      }

      // First request is still in flight; poll briefly to see if it finishes
      for (let poll = 0; poll < IN_FLIGHT_POLL_ATTEMPTS; poll++) {
        await sleep(pollIntervalMs);
        existing = await db.idempotencyKey.findUnique({
          where: {
            actorId_action_key: {
              actorId: options.actorId,
              action,
              key,
            },
          },
        });
        if (!existing) {
          break;
        }
        if (existing.statusCode !== null && existing.responseJson !== null) {
          return NextResponse.json(existing.responseJson, {
            status: existing.statusCode,
            headers: { "X-Idempotent-Replayed": "true" },
          });
        }
      }

      if (!existing && attempt === 0) {
        continue;
      }

      throw conflictError(
        "Permintaan yang sama sedang diproses. Mohon tunggu sebentar.",
      );
    }

    try {
      const result = await handler();
      await db.idempotencyKey.update({
        where: { id: record.id },
        data: {
          statusCode: result.status,
          responseJson: toJsonValue(result.body),
        },
      });
      return NextResponse.json(result.body, { status: result.status });
    } catch (err) {
      await db.idempotencyKey
        .delete({ where: { id: record.id } })
        .catch(() => undefined);
      throw err;
    }
  }

  throw conflictError(
    "Permintaan yang sama sedang diproses. Mohon tunggu sebentar.",
  );
}
