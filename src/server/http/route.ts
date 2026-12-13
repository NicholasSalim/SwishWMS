import { cache } from "react";
import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import {
  AppError,
  forbiddenError,
  serializeError,
  unauthorizedError,
  validationError,
} from "@/lib/errors";
import { logger } from "@/server/logging/logger";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
  validateSessionToken,
  type ValidatedSession,
} from "@/server/security/session";

export interface RequestMeta {
  ipAddress: string;
  userAgent: string | null;
}

export function extractRequestMeta(request: Request): RequestMeta {
  const netlifyIp = request.headers.get("x-nf-client-connection-ip");
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ipAddress =
    netlifyIp?.trim() ||
    forwarded?.split(",")[0]?.trim() ||
    realIp?.trim() ||
    "unknown";
  const userAgent = request.headers.get("user-agent");
  return { ipAddress, userAgent };
}

export const getCurrentSession = cache(
  async (): Promise<ValidatedSession | null> => {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return validateSessionToken(rawToken);
  },
);

export async function requireSession(options?: {
  allowMustChangePassword?: boolean;
}): Promise<ValidatedSession> {
  const session = await getCurrentSession();
  if (!session) {
    throw unauthorizedError();
  }
  if (
    session.actor.mustChangePassword &&
    !options?.allowMustChangePassword
  ) {
    throw forbiddenError(
      "Anda harus mengubah kata sandi terlebih dahulu sebelum melanjutkan.",
    );
  }
  return session;
}

const routeIdSchema = z
  .string()
  .trim()
  .min(1, "ID tidak valid.")
  .max(64, "ID tidak valid.")
  .regex(/^[a-zA-Z0-9_-]+$/, "Format ID tidak valid.");

export function parseRouteId(rawId: string): string {
  const parsed = routeIdSchema.safeParse(rawId);
  if (!parsed.success) {
    throw validationError("Format ID parameter tidak valid.");
  }
  return parsed.data;
}

export async function setSessionCookie(rawToken: string, expiresAt: Date) {
  const cookieStore = await cookies();
  cookieStore.set(
    SESSION_COOKIE_NAME,
    rawToken,
    buildSessionCookieOptions(expiresAt, process.env.NODE_ENV === "production"),
  );
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.set(
    SESSION_COOKIE_NAME,
    "",
    buildSessionCookieOptions(
      new Date(0),
      process.env.NODE_ENV === "production",
    ),
  );
}

const MAX_JSON_BODY_BYTES = 512 * 1024; // 512 KiB

/**
 * Defense-in-depth CSRF check for cookie-authenticated mutations:
 * rejects cross-site Sec-Fetch-Site headers and verifies Origin (or Referer
 * fallback when Origin is absent) against the request host.
 */
export function assertSameOrigin(request: Request): void {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    throw validationError("Permintaan lintas-origin tidak diizinkan.");
  }

  const rawHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const host = rawHost?.split(",")[0]?.trim();
  if (!host) {
    return;
  }

  const origin = request.headers.get("origin");
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw validationError("Header Origin permintaan tidak valid.");
    }

    if (originHost.toLowerCase() !== host.toLowerCase()) {
      throw validationError("Permintaan lintas-origin tidak diizinkan.");
    }
    return;
  }

  const referer = request.headers.get("referer");
  if (referer) {
    let refererHost: string;
    try {
      refererHost = new URL(referer).host;
    } catch {
      throw validationError("Header Referer permintaan tidak valid.");
    }

    if (refererHost.toLowerCase() !== host.toLowerCase()) {
      throw validationError("Permintaan lintas-origin tidak diizinkan.");
    }
  }
}

export async function parseJsonBody<T>(
  request: Request,
  schema: { parse: (data: unknown) => T },
  maxBytesOrOptions:
    | number
    | { maxBytes?: number; allowEmpty?: boolean } = MAX_JSON_BODY_BYTES,
): Promise<T> {
  const maxBytes =
    typeof maxBytesOrOptions === "number"
      ? maxBytesOrOptions
      : (maxBytesOrOptions.maxBytes ?? MAX_JSON_BODY_BYTES);
  const allowEmpty =
    typeof maxBytesOrOptions === "object" &&
    maxBytesOrOptions.allowEmpty === true;

  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const parsedLength = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new AppError(
        "PAYLOAD_TOO_LARGE",
        "Ukuran payload permintaan melebihi batas maksimum.",
        413,
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw validationError("Format JSON permintaan tidak valid.");
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      "Ukuran payload permintaan melebihi batas maksimum.",
      413,
    );
  }

  let raw: unknown;
  if (allowEmpty && rawText.trim() === "") {
    raw = {};
  } else {
    try {
      raw = JSON.parse(rawText);
    } catch {
      throw validationError("Format JSON permintaan tidak valid.");
    }
  }

  try {
    return schema.parse(raw);
  } catch (err) {
    if (err instanceof ZodError) {
      const firstIssue = err.issues[0];
      throw validationError(firstIssue?.message ?? "Data tidak valid.", {
        issues: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      });
    }
    throw err;
  }
}

export async function handleApiRoute(
  handler: () => Promise<NextResponse>,
): Promise<NextResponse> {
  const requestId = randomUUID();
  try {
    const response = await handler();
    response.headers.set("X-Request-Id", requestId);
    return response;
  } catch (err) {
    const { status, body } = serializeError(err);
    if (status >= 500) {
      logger.error("Unhandled API route error", {
        requestId,
        status,
        error: err,
      });
    }
    const response = NextResponse.json(body, { status });
    response.headers.set("X-Request-Id", requestId);
    if (
      status === 429 &&
      body.error.details &&
      typeof body.error.details === "object" &&
      "retryAfterSeconds" in body.error.details
    ) {
      const retryAfter = Number(
        (body.error.details as { retryAfterSeconds?: unknown })
          .retryAfterSeconds,
      );
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        response.headers.set("Retry-After", String(Math.ceil(retryAfter)));
      }
    }
    return response;
  }
}
