import type * as Sentry from "@sentry/nextjs";
import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";
import {
  redactSensitiveData,
  scrubSensitiveString,
} from "@/server/logging/logger";

export type SentryTransactionEvent = Parameters<
  NonNullable<
    NonNullable<Parameters<typeof Sentry.init>[0]>["beforeSendTransaction"]
  >
>[0];

export type SentryStreamedSpan = Parameters<
  Extract<
    NonNullable<NonNullable<Parameters<typeof Sentry.init>[0]>["beforeSendSpan"]>,
    (span: never) => unknown
  >
>[0];

const SENSITIVE_HEADER_PATTERN = /cookie|authorization|x-api-key/i;

function scrubRequest(
  request: ErrorEvent["request"] | SentryTransactionEvent["request"],
): void {
  if (!request) return;
  if ("cookies" in request) {
    delete request.cookies;
  }
  if ("data" in request) {
    delete request.data;
  }
  if (typeof request.url === "string") {
    request.url = scrubSensitiveString(request.url);
  }
  if (typeof request.query_string === "string") {
    const prefixed = request.query_string.startsWith("?")
      ? request.query_string
      : `?${request.query_string}`;
    const scrubbed = scrubSensitiveString(prefixed);
    request.query_string = request.query_string.startsWith("?")
      ? scrubbed
      : scrubbed.replace(/^\?/, "");
  } else if (
    request.query_string &&
    typeof request.query_string === "object"
  ) {
    request.query_string = redactSensitiveData(
      request.query_string,
    ) as typeof request.query_string;
  }
  if (request.headers) {
    const sanitizedHeaders: Record<string, string> = {};
    for (const [key, val] of Object.entries(request.headers)) {
      if (SENSITIVE_HEADER_PATTERN.test(key)) {
        sanitizedHeaders[key] = "[REDACTED]";
      } else {
        sanitizedHeaders[key] = scrubSensitiveString(String(val));
      }
    }
    request.headers = sanitizedHeaders;
  }
}

export function scrubSentryBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  if (breadcrumb.message) {
    breadcrumb.message = scrubSensitiveString(breadcrumb.message);
  }
  if (breadcrumb.data) {
    breadcrumb.data = redactSensitiveData(breadcrumb.data) as Record<
      string,
      unknown
    >;
  }
  return breadcrumb;
}

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  scrubRequest(event.request);
  if (event.message) {
    event.message = scrubSensitiveString(event.message);
  }
  if (event.exception?.values) {
    for (const ex of event.exception.values) {
      if (ex.value) {
        ex.value = scrubSensitiveString(ex.value);
      }
    }
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map(scrubSentryBreadcrumb);
  }
  if (event.extra) {
    event.extra = redactSensitiveData(event.extra) as Record<string, unknown>;
  }
  if (event.contexts) {
    event.contexts = redactSensitiveData(
      event.contexts,
    ) as ErrorEvent["contexts"];
  }
  return event;
}

export function scrubSentryTransaction(
  event: SentryTransactionEvent,
): SentryTransactionEvent {
  scrubRequest(event.request);
  if (event.transaction) {
    event.transaction = scrubSensitiveString(event.transaction);
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map(scrubSentryBreadcrumb);
  }
  if (event.extra) {
    event.extra = redactSensitiveData(event.extra) as Record<string, unknown>;
  }
  if (event.contexts) {
    event.contexts = redactSensitiveData(
      event.contexts,
    ) as SentryTransactionEvent["contexts"];
  }
  if (event.spans) {
    for (const span of event.spans) {
      if (span.description) {
        span.description = scrubSensitiveString(span.description);
      }
      if (span.data) {
        span.data = redactSensitiveData(span.data) as typeof span.data;
      }
    }
  }
  return event;
}

export function scrubSentrySpan(span: SentryStreamedSpan): SentryStreamedSpan {
  if (typeof span.name === "string") {
    span.name = scrubSensitiveString(span.name);
  }
  if (span.attributes && typeof span.attributes === "object") {
    span.attributes = redactSensitiveData(
      span.attributes,
    ) as SentryStreamedSpan["attributes"];
  }
  if (Array.isArray(span.links)) {
    for (const link of span.links) {
      if (link.attributes && typeof link.attributes === "object") {
        link.attributes = redactSensitiveData(
          link.attributes,
        ) as typeof link.attributes;
      }
    }
  }
  return span;
}
