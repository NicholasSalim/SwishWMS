import { describe, expect, it } from "vitest";
import {
  forbiddenError,
  rateLimitedError,
  serializeError,
  validationError,
} from "./errors";

describe("AppError serialization", () => {
  it("serializes domain errors with safe status codes and messages", () => {
    const err = validationError("Input tidak valid.", { field: "email" });
    expect(serializeError(err)).toEqual({
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Input tidak valid.",
          details: { field: "email" },
        },
      },
    });

    expect(serializeError(forbiddenError()).status).toBe(403);
    expect(serializeError(rateLimitedError("Terlalu banyak", 30))).toEqual({
      status: 429,
      body: {
        error: {
          code: "RATE_LIMITED",
          message: "Terlalu banyak",
          details: { retryAfterSeconds: 30 },
        },
      },
    });
  });

  it("masks unexpected errors so stack traces and secrets are never leaked", () => {
    const serialized = serializeError(
      new Error("FATAL: password authentication failed for user postgres"),
    );
    expect(serialized).toEqual({
      status: 500,
      body: {
        error: {
          code: "INTERNAL_ERROR",
          message: "Terjadi kesalahan pada server.",
        },
      },
    });
  });
});
