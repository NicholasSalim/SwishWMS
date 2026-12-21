import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import {
  conflictError,
  unauthorizedError,
  validationError,
} from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import { getEmailService, type EmailService } from "@/server/providers/email";
import { writeAuditLog } from "@/server/security/audit";
import { hashPassword, verifyPassword } from "@/server/security/password";
import { enforceRateLimit } from "@/server/security/rate-limit";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  createSession,
  revokeAllUserSessions,
  revokeOtherUserSessions,
  revokeSession,
} from "@/server/security/session";
import { generateOpaqueToken, hashToken } from "@/server/security/tokens";
import type { RequestMeta } from "@/server/http/route";
import type {
  ActivateAccountInput,
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
} from "./auth.schema";

const PASSWORD_RESET_TTL_MINUTES = 10;

let dummyPasswordHashPromise: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword("SwishWMS-Timing-Guard#9xQ2!");
  }
  return dummyPasswordHashPromise;
}

const FORGOT_PASSWORD_MIN_DURATION_MS = 250;
const GENERIC_LOGIN_ERROR = "Email atau kata sandi salah.";
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  "Jika email terdaftar dan aktif, tautan pemulihan kata sandi telah dikirim ke alamat email terdaftar.";

export interface AuthServiceDeps {
  db: PrismaClient;
  emailService: EmailService;
  appUrl: string;
  now: () => Date;
}

function resolveDeps(partial?: Partial<AuthServiceDeps>): AuthServiceDeps {
  return {
    db: partial?.db ?? defaultPrisma,
    emailService: partial?.emailService ?? getEmailService(),
    appUrl: partial?.appUrl ?? getServerEnv().APP_URL.replace(/\/+$/, ""),
    now: partial?.now ?? (() => new Date()),
  };
}

export async function loginWithPassword(
  input: LoginInput,
  meta: RequestMeta,
  partialDeps?: Partial<AuthServiceDeps>,
) {
  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await Promise.all([
    enforceRateLimit(
      {
        bucketKey: `login:ip:${meta.ipAddress}`,
        maxRequests: 15,
        windowSeconds: 15 * 60,
      },
      currentTime,
      db,
    ),
    enforceRateLimit(
      {
        bucketKey: `login:email:${hashToken(input.email)}`,
        maxRequests: 10,
        windowSeconds: 15 * 60,
      },
      currentTime,
      db,
    ),
  ]);

  const user = await db.user.findUnique({
    where: { email: input.email },
  });

  if (!user || user.status !== "ACTIVE" || !user.passwordHash) {
    // Perform dummy Argon2id verification to equalize response timing and prevent email enumeration
    await verifyPassword(await getDummyPasswordHash(), input.password);
    await writeAuditLog(
      {
        actorId: user?.id ?? null,
        action: "LOGIN_FAILED",
        entityType: "User",
        entityId: user?.id ?? null,
        metadata: {
          reason: !user ? "USER_NOT_FOUND" : `STATUS_${user.status}`,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      db,
    );
    throw unauthorizedError(GENERIC_LOGIN_ERROR);
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    await writeAuditLog(
      {
        actorId: user.id,
        action: "LOGIN_FAILED",
        entityType: "User",
        entityId: user.id,
        metadata: { reason: "INVALID_PASSWORD" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      db,
    );
    throw unauthorizedError(GENERIC_LOGIN_ERROR);
  }

  const session = await createSession(
    {
      userId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    { now: currentTime, db },
  );

  await writeAuditLog(
    {
      actorId: user.id,
      action: "LOGIN_SUCCESS",
      entityType: "Session",
      entityId: session.sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );

  return {
    sessionId: session.sessionId,
    rawToken: session.rawToken,
    expiresAt: session.expiresAt,
    user: {
      id: user.id,
      employeeCode: user.employeeCode,
      email: user.email,
      fullName: user.fullName,
      mustChangePassword: user.mustChangePassword,
    },
  };
}

export async function logoutSession(
  sessionId: string,
  actorId: string,
  meta: RequestMeta,
  partialDeps?: Partial<AuthServiceDeps>,
) {
  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await revokeSession(sessionId, "LOGOUT", { now: currentTime, db });
  await writeAuditLog(
    {
      actorId,
      action: "LOGOUT",
      entityType: "Session",
      entityId: sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );
}

export async function activateAccount(
  input: ActivateAccountInput,
  meta: RequestMeta,
  partialDeps?: Partial<AuthServiceDeps>,
) {
  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await enforceRateLimit(
    {
      bucketKey: `activate:ip:${meta.ipAddress}`,
      maxRequests: 10,
      windowSeconds: 15 * 60,
    },
    currentTime,
    db,
  );

  const tokenHash = hashToken(input.token);
  const tokenRecord = await db.accountToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !tokenRecord ||
    tokenRecord.type !== "ACCOUNT_ACTIVATION" ||
    tokenRecord.usedAt !== null ||
    tokenRecord.expiresAt <= currentTime ||
    tokenRecord.user.status !== "PENDING_ACTIVATION" ||
    !isTargetEmailStillValid(tokenRecord.targetEmail, tokenRecord.user)
  ) {
    throw validationError("Tautan aktivasi tidak valid atau sudah kedaluwarsa.");
  }

  const passwordHash = await hashPassword(input.password);
  const promotePendingEmail =
    tokenRecord.targetEmail &&
    tokenRecord.user.pendingEmail?.toLowerCase() ===
      tokenRecord.targetEmail.toLowerCase()
      ? tokenRecord.targetEmail.toLowerCase()
      : null;

  try {
    await db.$transaction(async (tx) => {
      const claimed = await tx.accountToken.updateMany({
        where: { id: tokenRecord.id, usedAt: null },
        data: { usedAt: currentTime },
      });
      if (claimed.count !== 1) {
        throw validationError(
          "Tautan aktivasi tidak valid atau sudah digunakan.",
        );
      }

      const activated = await tx.user.updateMany({
        where: { id: tokenRecord.userId, status: "PENDING_ACTIVATION" },
        data: {
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: false,
          activatedAt: currentTime,
          ...(promotePendingEmail
            ? { email: promotePendingEmail, pendingEmail: null }
            : {}),
        },
      });
      if (activated.count !== 1) {
        throw validationError(
          "Tautan aktivasi tidak valid atau akun sudah tidak berstatus menunggu aktivasi.",
        );
      }

      await writeAuditLog(
        {
          actorId: tokenRecord.userId,
          action: "ACCOUNT_ACTIVATED",
          entityType: "User",
          entityId: tokenRecord.userId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      throw conflictError(
        "Alamat email pemulihan sudah digunakan oleh akun lain. Hubungi Administrator Sistem.",
      );
    }
    throw err;
  }

  return {
    message: "Akun berhasil diaktifkan. Silakan masuk menggunakan email dan kata sandi Anda.",
  };
}

export async function requestPasswordReset(
  input: ForgotPasswordInput,
  meta: RequestMeta,
  partialDeps?: Partial<AuthServiceDeps>,
) {
  const { db, emailService, appUrl, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await Promise.all([
    enforceRateLimit(
      {
        bucketKey: `forgot:ip:${meta.ipAddress}`,
        maxRequests: 10,
        windowSeconds: 15 * 60,
      },
      currentTime,
      db,
    ),
    enforceRateLimit(
      {
        bucketKey: `forgot:email:${hashToken(input.email)}`,
        maxRequests: 5,
        windowSeconds: 15 * 60,
      },
      currentTime,
      db,
    ),
  ]);

  const startedAt = Date.now();
  const user = await db.user.findUnique({
    where: { email: input.email },
  });

  // Do not allow self-service forgot-password to override or revoke an in-flight
  // admin-assisted recovery (indicated by pendingEmail being set).
  if (user && user.status === "ACTIVE" && !user.pendingEmail) {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(
      currentTime.getTime() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
    );

    await db.$transaction(async (tx) => {
      await tx.accountToken.updateMany({
        where: {
          userId: user.id,
          type: "PASSWORD_RESET",
          usedAt: null,
        },
        data: { usedAt: currentTime },
      });

      await tx.accountToken.create({
        data: {
          userId: user.id,
          type: "PASSWORD_RESET",
          tokenHash,
          targetEmail: user.email,
          expiresAt,
        },
      });

      await writeAuditLog(
        {
          actorId: user.id,
          action: "PASSWORD_RESET_REQUESTED",
          entityType: "User",
          entityId: user.id,
          metadata: { expiresAt: expiresAt.toISOString() },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    await emailService.send({
      to: user.email,
      subject: "SwishWMS — Tautan Reset Kata Sandi",
      text: [
        `Halo ${user.fullName},`,
        "",
        "Kami menerima permintaan reset kata sandi untuk akun SwishWMS Anda.",
        `Buka tautan berikut dalam ${PASSWORD_RESET_TTL_MINUTES} menit untuk mengatur kata sandi baru:`,
        resetUrl,
        "",
        "Jika Anda tidak mengajukan permintaan ini, abaikan email ini.",
      ].join("\n"),
    });
  }

  if (process.env.NODE_ENV !== "test") {
    const elapsed = Date.now() - startedAt;
    const remaining = FORGOT_PASSWORD_MIN_DURATION_MS - elapsed;
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
  }

  return { message: GENERIC_FORGOT_PASSWORD_MESSAGE };
}

export async function resetPasswordWithToken(
  input: ResetPasswordInput,
  meta: RequestMeta,
  partialDeps?: Partial<AuthServiceDeps>,
) {
  const { db, emailService, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await enforceRateLimit(
    {
      bucketKey: `reset:ip:${meta.ipAddress}`,
      maxRequests: 10,
      windowSeconds: 15 * 60,
    },
    currentTime,
    db,
  );

  const tokenHash = hashToken(input.token);
  const tokenRecord = await db.accountToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !tokenRecord ||
    tokenRecord.type !== "PASSWORD_RESET" ||
    tokenRecord.usedAt !== null ||
    tokenRecord.expiresAt <= currentTime ||
    tokenRecord.user.status !== "ACTIVE" ||
    !isTargetEmailStillValid(tokenRecord.targetEmail, tokenRecord.user)
  ) {
    throw validationError(
      "Tautan reset kata sandi tidak valid atau sudah kedaluwarsa.",
    );
  }

  const passwordHash = await hashPassword(input.password);
  const promotePendingEmail =
    tokenRecord.targetEmail &&
    tokenRecord.user.pendingEmail?.toLowerCase() ===
      tokenRecord.targetEmail.toLowerCase()
      ? tokenRecord.targetEmail.toLowerCase()
      : null;

  try {
    await db.$transaction(async (tx) => {
      const claimed = await tx.accountToken.updateMany({
        where: { id: tokenRecord.id, usedAt: null },
        data: { usedAt: currentTime },
      });
      if (claimed.count !== 1) {
        throw validationError(
          "Tautan reset kata sandi tidak valid atau sudah digunakan.",
        );
      }

      const updated = await tx.user.updateMany({
        where: { id: tokenRecord.userId, status: "ACTIVE" },
        data: {
          passwordHash,
          mustChangePassword: false,
          ...(promotePendingEmail
            ? { email: promotePendingEmail, pendingEmail: null }
            : {}),
        },
      });
      if (updated.count !== 1) {
        throw validationError(
          "Tautan reset kata sandi tidak valid atau akun sudah tidak aktif.",
        );
      }

      await revokeAllUserSessions(tokenRecord.userId, "PASSWORD_RESET", {
        now: currentTime,
        db: tx,
      });

      await writeAuditLog(
        {
          actorId: tokenRecord.userId,
          action: "PASSWORD_RESET_COMPLETED",
          entityType: "User",
          entityId: tokenRecord.userId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      throw conflictError(
        "Alamat email pemulihan sudah digunakan oleh akun lain. Hubungi Administrator Sistem.",
      );
    }
    throw err;
  }

  await emailService.send({
    to: promotePendingEmail ?? tokenRecord.user.email,
    subject: "SwishWMS — Kata Sandi Anda Telah Diubah",
    text: [
      `Halo ${tokenRecord.user.fullName},`,
      "",
      "Kata sandi akun SwishWMS Anda telah berhasil diubah dan seluruh sesi sebelumnya telah dicabut.",
      "Jika Anda tidak melakukan perubahan ini, segera hubungi Administrator Sistem.",
    ].join("\n"),
  });

  return {
    message: "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.",
  };
}

export async function changeOwnPassword(
  actor: AuthenticatedActor,
  currentSessionId: string,
  input: ChangePasswordInput,
  meta: RequestMeta,
  partialDeps?: Partial<AuthServiceDeps>,
) {
  const { db, emailService, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await enforceRateLimit(
    {
      bucketKey: `change-password:user:${actor.userId}`,
      maxRequests: 10,
      windowSeconds: 15 * 60,
    },
    currentTime,
    db,
  );

  const user = await db.user.findUnique({
    where: { id: actor.userId },
  });

  if (!user || user.status !== "ACTIVE" || !user.passwordHash) {
    throw unauthorizedError();
  }

  const currentValid = await verifyPassword(
    user.passwordHash,
    input.currentPassword,
  );
  if (!currentValid) {
    await writeAuditLog(
      {
        actorId: user.id,
        action: "PASSWORD_CHANGE_FAILED",
        entityType: "User",
        entityId: user.id,
        metadata: { reason: "INVALID_CURRENT_PASSWORD" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      db,
    );
    throw validationError("Kata sandi saat ini tidak sesuai.");
  }

  if (input.currentPassword === input.newPassword) {
    throw validationError("Kata sandi baru harus berbeda dari kata sandi saat ini.");
  }

  const newHash = await hashPassword(input.newPassword);

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
      },
    });

    await revokeOtherUserSessions(user.id, currentSessionId, "PASSWORD_CHANGED", {
      now: currentTime,
      db: tx,
    });

    await writeAuditLog(
      {
        actorId: user.id,
        action: "PASSWORD_CHANGED",
        entityType: "User",
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  await emailService.send({
    to: user.email,
    subject: "SwishWMS — Notifikasi Perubahan Kata Sandi",
    text: [
      `Halo ${user.fullName},`,
      "",
      "Kata sandi akun SwishWMS Anda baru saja diubah. Sesi pada perangkat lain telah dicabut.",
      "Jika Anda tidak melakukan tindakan ini, segera hubungi Administrator Sistem.",
    ].join("\n"),
  });

  return {
    message: "Kata sandi berhasil diubah. Sesi perangkat lain telah dicabut.",
  };
}

export type AccountTokenPurpose = "ACCOUNT_ACTIVATION" | "PASSWORD_RESET";

const accountTokenQuerySchema = z.string().trim().min(16).max(512);

function isTargetEmailStillValid(
  targetEmail: string | null | undefined,
  user: { email?: string | null; pendingEmail?: string | null },
): boolean {
  if (!targetEmail) {
    return true;
  }
  const normalizedTarget = targetEmail.toLowerCase();
  const currentEmail = user.email?.toLowerCase() ?? null;
  const pendingEmail = user.pendingEmail?.toLowerCase() ?? null;
  return normalizedTarget === currentEmail || normalizedTarget === pendingEmail;
}

export async function isValidAccountToken(
  rawToken: string | undefined,
  purpose: AccountTokenPurpose,
  partialDeps?: Partial<AuthServiceDeps>,
): Promise<boolean> {
  const parsed = accountTokenQuerySchema.safeParse(rawToken);
  if (!parsed.success) {
    return false;
  }
  const token = parsed.data;

  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();

  const tokenHash = hashToken(token);
  const tokenRecord = await db.accountToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !tokenRecord ||
    tokenRecord.type !== purpose ||
    tokenRecord.usedAt !== null ||
    tokenRecord.expiresAt <= currentTime ||
    !isTargetEmailStillValid(tokenRecord.targetEmail, tokenRecord.user)
  ) {
    return false;
  }

  if (purpose === "ACCOUNT_ACTIVATION") {
    return tokenRecord.user.status === "PENDING_ACTIVATION";
  }

  return tokenRecord.user.status === "ACTIVE";
}
