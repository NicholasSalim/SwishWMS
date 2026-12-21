import { describe, expect, it } from "vitest";
import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";
import {
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentrySpan,
  scrubSentryTransaction,
  type SentryStreamedSpan,
  type SentryTransactionEvent,
} from "./sentry-scrub";

describe("sentry-scrub", () => {
  it("redacts ?token= URLs, query_string, Referer, cookies, data, breadcrumbs, and extra on error events", () => {
    const event = {
      message: "Failed loading https://wms.example.com/reset-password?token=raw-secret-123",
      request: {
        url: "https://wms.example.com/activate?token=act-secret-456&lang=id",
        query_string: "token=act-secret-456&lang=id",
        cookies: { swish_wms_session: "sess-cookie" },
        data: { token: "act-secret-456", password: "Password123!" },
        headers: {
          cookie: "swish_wms_session=sess-cookie",
          authorization: "Bearer jwt-token",
          referer: "https://wms.example.com/activate?token=act-secret-456",
        },
      },
      breadcrumbs: [
        {
          category: "navigation",
          data: {
            from: "/login",
            to: "/reset-password?token=raw-secret-123",
          },
        },
      ],
      extra: {
        resetUrl: "https://wms.example.com/reset-password?token=raw-secret-123",
        password: "Password123!",
      },
    } as unknown as ErrorEvent;

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.message).not.toContain("raw-secret-123");
    expect(scrubbed.request?.cookies).toBeUndefined();
    expect(scrubbed.request?.data).toBeUndefined();
    expect(scrubbed.request?.url).toBe(
      "https://wms.example.com/activate?token=[REDACTED]&lang=id",
    );
    expect(scrubbed.request?.query_string).toBe("token=[REDACTED]&lang=id");
    expect(scrubbed.request?.headers?.cookie).toBe("[REDACTED]");
    expect(scrubbed.request?.headers?.authorization).toBe("[REDACTED]");
    expect(scrubbed.request?.headers?.referer).toBe(
      "https://wms.example.com/activate?token=[REDACTED]",
    );
    expect(scrubbed.breadcrumbs?.[0]?.data?.to).toBe(
      "/reset-password?token=[REDACTED]",
    );
    expect(scrubbed.extra?.resetUrl).toBe(
      "https://wms.example.com/reset-password?token=[REDACTED]",
    );
    expect(scrubbed.extra?.password).toBe("[REDACTED]");
  });

  it("redacts ?token= in sampled performance transactions and spans", () => {
    const tx = {
      transaction: "GET /activate?token=act-secret-789",
      request: {
        url: "https://wms.example.com/activate?token=act-secret-789",
        query_string: "?token=act-secret-789",
        headers: {
          referer: "https://wms.example.com/reset-password?token=rst-secret-999",
        },
      },
      spans: [
        {
          description: "GET /reset-password?token=rst-secret-999",
          data: {
            "url.full": "https://wms.example.com/reset-password?token=rst-secret-999",
          },
        },
      ],
    } as unknown as SentryTransactionEvent;

    const scrubbed = scrubSentryTransaction(tx);

    expect(scrubbed.transaction).toBe("GET /activate?token=[REDACTED]");
    expect(scrubbed.request?.url).toBe(
      "https://wms.example.com/activate?token=[REDACTED]",
    );
    expect(scrubbed.request?.query_string).toBe("?token=[REDACTED]");
    expect(scrubbed.request?.headers?.referer).toBe(
      "https://wms.example.com/reset-password?token=[REDACTED]",
    );
    expect(scrubbed.spans?.[0]?.description).toBe(
      "GET /reset-password?token=[REDACTED]",
    );
    expect(scrubbed.spans?.[0]?.data?.["url.full"]).toBe(
      "https://wms.example.com/reset-password?token=[REDACTED]",
    );
  });

  it("scrubs standalone breadcrumbs", () => {
    const crumb: Breadcrumb = {
      message: "Navigating to /activate?token=secret-abc",
      data: { url: "https://wms.example.com/activate?token=secret-abc" },
    };
    const scrubbed = scrubSentryBreadcrumb(crumb);
    expect(scrubbed.message).toBe("Navigating to /activate?token=[REDACTED]");
    expect(scrubbed.data?.url).toBe(
      "https://wms.example.com/activate?token=[REDACTED]",
    );
  });

  it("scrubs streamed spans via beforeSendSpan (Sentry v11 default traceLifecycle)", () => {
    const span = {
      trace_id: "trace-1",
      span_id: "span-1",
      name: "GET /reset-password?token=rst-stream-123",
      start_timestamp: 1000,
      status: "ok",
      is_segment: true,
      attributes: {
        "url.full": "https://wms.example.com/reset-password?token=rst-stream-123",
        "http.query": "?token=rst-stream-123&lang=id",
        "http.request.header.cookie": "swish_wms_session=secret-cookie",
        "http.request.header.authorization": "Bearer secret-jwt",
      },
      links: [
        {
          trace_id: "trace-0",
          span_id: "span-0",
          attributes: {
            referer: "https://wms.example.com/activate?token=act-link-456",
          },
        },
      ],
    } as unknown as SentryStreamedSpan;

    const scrubbed = scrubSentrySpan(span);

    expect(scrubbed.name).toBe("GET /reset-password?token=[REDACTED]");
    expect(scrubbed.attributes["url.full"]).toBe(
      "https://wms.example.com/reset-password?token=[REDACTED]",
    );
    expect(scrubbed.attributes["http.query"]).toBe("?token=[REDACTED]&lang=id");
    expect(scrubbed.attributes["http.request.header.cookie"]).toBe("[REDACTED]");
    expect(scrubbed.attributes["http.request.header.authorization"]).toBe(
      "[REDACTED]",
    );
    expect(scrubbed.links?.[0]?.attributes?.referer).toBe(
      "https://wms.example.com/activate?token=[REDACTED]",
    );
  });
});
