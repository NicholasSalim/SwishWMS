/**
 * Structured JSON logger with automatic redaction of sensitive keys and
 * inline credential patterns (connection strings, bearer tokens, passwords).
 */

type LogLevel = "info" | "warn" | "error";

const REDACTED_KEY_PATTERN =
  /pass(word)?|token|secret|cookie|authorization|api[-_]?key|smtp|database_url|direct_url|connection_?string|credential|private[-_]?key/i;

const INLINE_SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[REDACTED]@"],
  [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]"],
  [
    /([?&](?:token|access_token|reset_token|code|secret|password|api_key)=)[^&#\s]+/gi,
    "$1[REDACTED]",
  ],
];

export function scrubSensitiveString(text: string): string {
  let result = text;
  for (const [pattern, replacement] of INLINE_SECRET_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return scrubSensitiveString(value);
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubSensitiveString(value.message),
      ...(process.env.NODE_ENV !== "production" && value.stack
        ? { stack: scrubSensitiveString(value.stack) }
        : {}),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactSensitiveData(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function safeStringify(payload: unknown): string {
  try {
    return JSON.stringify(payload, (_key, val) =>
      typeof val === "bigint" ? val.toString() : val,
    );
  } catch {
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      service: "swish-wms",
      message: "Failed to serialize log entry",
    });
  }
}

function emit(
  level: LogLevel,
  message: string,
  context?: Record<string, unknown>,
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: "swish-wms",
    message: scrubSensitiveString(message),
    ...(context
      ? { context: redactSensitiveData(context) as Record<string, unknown> }
      : {}),
  };

  const serialized = safeStringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }
}

export const logger = {
  info(message: string, context?: Record<string, unknown>) {
    emit("info", message, context);
  },
  warn(message: string, context?: Record<string, unknown>) {
    emit("warn", message, context);
  },
  error(message: string, context?: Record<string, unknown>) {
    emit("error", message, context);
  },
};
