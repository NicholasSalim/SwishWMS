import nodemailer, { type Transporter } from "nodemailer";
import { getServerEnv } from "@/lib/env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailService {
  send(message: EmailMessage): Promise<void>;
}

export class InMemoryEmailService implements EmailService {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

export class ConsoleEmailService implements EmailService {
  async send(message: EmailMessage): Promise<void> {
    console.info(
      `[SwishWMS Dev Email] to=${message.to} subject="${message.subject}"\n${message.text}`,
    );
  }
}

export class SmtpEmailService implements EmailService {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: {
    host: string;
    port: number;
    user: string;
    pass: string;
    from: string;
  }) {
    this.from = config.from;
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      requireTLS: config.port !== 465,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    });
  }

  private static isTransientError(err: unknown): boolean {
    if (!err || typeof err !== "object") return false;
    const e = err as { code?: unknown; responseCode?: unknown };
    if (
      typeof e.code === "string" &&
      (e.code === "ECONNRESET" ||
        e.code === "ETIMEDOUT" ||
        e.code === "ESOCKET" ||
        e.code === "ECONNECTION" ||
        e.code === "EAI_AGAIN")
    ) {
      return true;
    }
    if (
      typeof e.responseCode === "number" &&
      e.responseCode >= 400 &&
      e.responseCode < 500
    ) {
      return true;
    }
    return false;
  }

  async send(message: EmailMessage): Promise<void> {
    const maxAttempts = 3;
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.transporter.sendMail({
          from: this.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
        return;
      } catch (err) {
        lastError = err;
        if (attempt === maxAttempts || !SmtpEmailService.isTransientError(err)) {
          throw err;
        }
        const jitterMs = Math.floor(Math.random() * 100);
        const backoffMs = 250 * attempt + jitterMs;
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
    throw lastError;
  }
}

let cachedEmailService: EmailService | null = null;

export function getEmailService(): EmailService {
  if (cachedEmailService) {
    return cachedEmailService;
  }

  const env = getServerEnv();
  if (env.SMTP_HOST) {
    cachedEmailService = new SmtpEmailService({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      from: env.EMAIL_FROM,
    });
  } else if (env.NODE_ENV === "production") {
    throw new Error(
      "SMTP_HOST must be configured in production to send account recovery and verification emails.",
    );
  } else if (env.NODE_ENV === "test") {
    cachedEmailService = new InMemoryEmailService();
  } else {
    cachedEmailService = new ConsoleEmailService();
  }

  return cachedEmailService;
}

export function setEmailServiceForTests(service: EmailService | null) {
  cachedEmailService = service;
}
