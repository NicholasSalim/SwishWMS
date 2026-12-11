export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "UNPROCESSABLE_ENTITY"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function validationError(
  message: string,
  details?: Record<string, unknown>,
) {
  return new AppError("VALIDATION_ERROR", message, 400, details);
}

export function unauthorizedError(message = "Sesi tidak valid atau telah berakhir.") {
  return new AppError("UNAUTHORIZED", message, 401);
}

export function forbiddenError(
  message = "Anda tidak memiliki izin untuk melakukan tindakan ini.",
) {
  return new AppError("FORBIDDEN", message, 403);
}

export function notFoundError(message = "Data tidak ditemukan.") {
  return new AppError("NOT_FOUND", message, 404);
}

export function conflictError(message: string) {
  return new AppError("CONFLICT", message, 409);
}

export function rateLimitedError(
  message = "Terlalu banyak permintaan. Silakan coba lagi nanti.",
  retryAfterSeconds?: number,
) {
  return new AppError(
    "RATE_LIMITED",
    message,
    429,
    retryAfterSeconds !== undefined ? { retryAfterSeconds } : undefined,
  );
}

export interface SerializedErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

export function serializeError(err: unknown): {
  status: number;
  body: SerializedErrorResponse;
} {
  if (err instanceof AppError) {
    return {
      status: err.statusCode,
      body: {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "Terjadi kesalahan pada server.",
      },
    },
  };
}
