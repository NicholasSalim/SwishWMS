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

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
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
