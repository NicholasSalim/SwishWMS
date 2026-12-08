import { cache } from "react";
import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import {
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

/**
 * Defense-in-depth CSRF check for cookie-authenticated mutations:
 * when a browser sends an Origin header, ensure it matches the request's Host.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) {
    return;
  }

  const rawHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const host = rawHost?.split(",")[0]?.trim();
  if (!host) {
    return;
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw validationError("Header Origin permintaan tidak valid.");
  }

  if (originHost.toLowerCase() !== host.toLowerCase()) {
    throw validationError("Permintaan lintas-origin tidak diizinkan.");
  }
}

export async function parseJsonBody<T>(
  request: Request,
  schema: { parse: (data: unknown) => T },
): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw validationError("Format JSON permintaan tidak valid.");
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
    return response;
  }
}
