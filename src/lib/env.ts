import { z } from "zod";
import { DEFAULT_TIMEZONE } from "@/lib/format";

const SSL_REQUIRED_MODES = new Set(["require", "verify-ca", "verify-full"]);

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

function hasEnforcedPostgresSsl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const mode = parsed.searchParams.get("sslmode")?.toLowerCase();
    return mode ? SSL_REQUIRED_MODES.has(mode) : false;
  } catch {
    return false;
  }
}

const serverEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    APP_URL: z.string().url().default("http://localhost:3000"),
    DEFAULT_TIMEZONE: z.string().min(1).default(DEFAULT_TIMEZONE),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    DIRECT_URL: z.string().min(1).optional(),
    SESSION_INACTIVITY_HOURS: z.coerce.number().int().positive().default(8),
    SESSION_MAX_LIFETIME_HOURS: z.coerce.number().int().positive().default(24),
    SMTP_HOST: z.string().optional().default(""),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: z.string().optional().default(""),
    SMTP_PASS: z.string().optional().default(""),
    EMAIL_FROM: z.string().min(1).default("SwishWMS <no-reply@example.com>"),
    SENTRY_DSN: z.string().optional().default(""),
    SENTRY_ENVIRONMENT: z.string().optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== "production" || process.env.CI === "true") {
      return;
    }
    if (!data.APP_URL.startsWith("https://") || isLocalhostUrl(data.APP_URL)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["APP_URL"],
        message: "APP_URL must be an explicit https:// URL in production.",
      });
    }
    if (
      !isLocalhostUrl(data.DATABASE_URL) &&
      !hasEnforcedPostgresSsl(data.DATABASE_URL)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message:
          "DATABASE_URL must enforce TLS (sslmode=require, verify-ca, or verify-full) in production.",
      });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${issues}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetServerEnvCacheForTests() {
  cachedEnv = null;
}
