import { cache } from "react";
import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { z, ZodError } from "zod";
import type { Locale } from "@/i18n/id";
import {
  localizeErrorPayload,
  localizeResponseMessage,
} from "@/i18n/server-en";
import {
  AppError,
  forbiddenError,
  serializeError,
  unauthorizedError,
  validationError,
} from "@/lib/errors";
import {
  withIdempotency,
  type IdempotentResult,
} from "@/server/http/idempotency";
import { logger } from "@/server/logging/logger";
import type { AuthenticatedActor } from "@/server/security/rbac";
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

export async function getRequestLocale(): Promise<Locale> {
  try {
    const cookieStore = await cookies();
    return cookieStore.get("swish_locale")?.value === "en" ? "en" : "id";
  } catch {
    return "id";
  }
}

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

function assertHeaderHostMatches(
  headerValue: string,
  headerLabel: string,
  host: string,
): void {
  let headerHost: string;
  try {
    headerHost = new URL(headerValue).host;
  } catch {
    throw validationError(`Header ${headerLabel} permintaan tidak valid.`);
  }
  if (headerHost.toLowerCase() !== host.toLowerCase()) {
    throw validationError("Permintaan lintas-origin tidak diizinkan.");
  }
}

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
  if (!host) return;

  const origin = request.headers.get("origin");
  if (origin) {
    assertHeaderHostMatches(origin, "Origin", host);
    return;
  }

  const referer = request.headers.get("referer");
  if (referer) {
    assertHeaderHostMatches(referer, "Referer", host);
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
      Sentry.captureException(err, {
        tags: { requestId, status: String(status) },
      });
    }
    const locale = await getRequestLocale();
    const localizedBody = localizeErrorPayload(body, locale);
    const response = NextResponse.json(localizedBody, { status });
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

export type IdRouteContext = { params: Promise<{ id: string }> };

export function parseSearchParams<T>(
  request: Request,
  schema: {
    safeParse: (data: unknown) =>
      | { success: true; data: T }
      | { success: false; error: { issues: Array<{ message?: string }> } };
  },
  messageOrOptions:
    | string
    | { fallbackMessage?: string; fixedMessage?: string } = "Parameter pencarian tidak valid.",
): T {
  const rawParams: Record<string, string> = {};
  for (const [k, v] of new URL(request.url).searchParams.entries()) {
    if (v.trim() !== "") rawParams[k] = v;
  }
  const parsed = schema.safeParse(rawParams);
  if (!parsed.success) {
    if (typeof messageOrOptions === "object" && messageOrOptions.fixedMessage) {
      throw validationError(messageOrOptions.fixedMessage);
    }
    const fallback =
      typeof messageOrOptions === "string"
        ? messageOrOptions
        : (messageOrOptions.fallbackMessage ?? "Parameter pencarian tidak valid.");
    throw validationError(parsed.error.issues[0]?.message ?? fallback);
  }
  return parsed.data;
}

export async function localizedJson<T>(
  body: T,
  init?: ResponseInit,
): Promise<NextResponse> {
  const locale = await getRequestLocale();
  return NextResponse.json(localizeResponseMessage(body, locale), init);
}

export function handleAuthGet(
  handler: (actor: AuthenticatedActor) => Promise<unknown>,
): Promise<NextResponse> {
  return handleApiRoute(async () => {
    const session = await requireSession();
    return NextResponse.json(await handler(session.actor));
  });
}

interface MutationRouteOptions {
  context?: IdRouteContext;
  schema?: { parse: (data: unknown) => unknown };
  allowEmpty?: boolean;
}

type ResolvedId<O> = O extends { context: IdRouteContext } ? string : undefined;
type ResolvedBody<O> = O extends {
  schema: { parse: (data: unknown) => infer B };
}
  ? B
  : undefined;

interface MutationRouteContext<O extends MutationRouteOptions> {
  session: ValidatedSession;
  actor: AuthenticatedActor;
  id: ResolvedId<O>;
  body: ResolvedBody<O>;
  meta: RequestMeta;
}

async function resolveMutationContext<O extends MutationRouteOptions>(
  request: Request,
  options: O,
): Promise<MutationRouteContext<O>> {
  assertSameOrigin(request);
  const session = await requireSession();
  const id = (
    options.context ? parseRouteId((await options.context.params).id) : undefined
  ) as ResolvedId<O>;
  const body = (
    options.schema
      ? await parseJsonBody(
          request,
          options.schema,
          options.allowEmpty ? { allowEmpty: true } : undefined,
        )
      : undefined
  ) as ResolvedBody<O>;
  return {
    session,
    actor: session.actor,
    id,
    body,
    meta: extractRequestMeta(request),
  };
}

export function handleIdempotentPost<T, O extends MutationRouteOptions>(
  request: Request,
  options: O,
  handler: (ctx: MutationRouteContext<O>) => Promise<IdempotentResult<T>>,
): Promise<NextResponse> {
  return handleApiRoute(async () => {
    const ctx = await resolveMutationContext(request, options);
    const locale = await getRequestLocale();
    let requestPayload: unknown = null;
    if (options.schema) {
      requestPayload = ctx.body;
    } else if (ctx.id) {
      requestPayload = { id: ctx.id };
    }
    return withIdempotency(
      { request, actorId: ctx.actor.userId, requestPayload },
      async () => {
        const res = await handler(ctx);
        return {
          status: res.status,
          body: localizeResponseMessage(res.body, locale),
        };
      },
    );
  });
}

export function handleAuthMutation<T, O extends MutationRouteOptions>(
  request: Request,
  options: O,
  handler: (ctx: MutationRouteContext<O>) => Promise<T>,
): Promise<NextResponse> {
  return handleApiRoute(async () => {
    const ctx = await resolveMutationContext(request, options);
    const locale = await getRequestLocale();
    const result = await handler(ctx);
    return NextResponse.json(localizeResponseMessage(result, locale));
  });
}
