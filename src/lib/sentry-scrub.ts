import type { ErrorEvent } from "@sentry/nextjs";
import { scrubSensitiveString } from "@/server/logging/logger";

const SENSITIVE_HEADER_PATTERN =
  /cookie|authorization|x-api-key/i;

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    if ("cookies" in event.request) {
      delete event.request.cookies;
    }
    if (event.request.headers) {
      const sanitizedHeaders: Record<string, string> = {};
      for (const [key, val] of Object.entries(event.request.headers)) {
        if (SENSITIVE_HEADER_PATTERN.test(key)) {
          sanitizedHeaders[key] = "[REDACTED]";
        } else {
          sanitizedHeaders[key] = scrubSensitiveString(String(val));
        }
      }
      event.request.headers = sanitizedHeaders;
    }
  }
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
  return event;
}
