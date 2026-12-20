import type { PrismaClient } from "@prisma/client";
import { getServerEnv } from "@/lib/env";
import {
  conflictError,
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import { normalizePagination, buildPaginationMeta } from "@/server/db/utils";
import type { RequestMeta } from "@/server/http/route";
import { getEmailService, type EmailService } from "@/server/providers/email";
import { writeAuditLog } from "@/server/security/audit";
import { enforceRateLimit } from "@/server/security/rate-limit";
import {
  assertAuthorized,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  revokeAllUserSessions,
  revokeOtherUserSessions,
} from "@/server/security/session";
import { generateOpaqueToken, hashToken } from "@/server/security/tokens";
import type {
  AdminRecoverEmployeeInput,
  CreateEmployeeInput,
  ListEmployeesQuery,
  UpdateEmployeeInput,
} from "./employee.schema";

const ACTIVATION_TTL_MINUTES = 10;
const ADMIN_RESET_TTL_MINUTES = 10;

export interface EmployeeServiceDeps {
  db: PrismaClient;
  emailService: EmailService;
  appUrl: string;
  now: () => Date;
}

function resolveDeps(partial?: Partial<EmployeeServiceDeps>): EmployeeServiceDeps {
  return {
    db: partial?.db ?? defaultPrisma,
    emailService: partial?.emailService ?? getEmailService(),
    appUrl: partial?.appUrl ?? getServerEnv().APP_URL.replace(/\/+$/, ""),
    now: partial?.now ?? (() => new Date()),
  };
}

export async function listEmployees(
  actor: AuthenticatedActor,
  query: Partial<ListEmployeesQuery>,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "employee:read" });
  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();
  const { page, pageSize } = normalizePagination(query);

  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { employeeCode: { contains: query.search, mode: "insensitive" as const } },
            { fullName: { contains: query.search, mode: "insensitive" as const } },
            { email: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [users, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        employeeCode: true,
        email: true,
        pendingEmail: true,
        fullName: true,
        status: true,
        mustChangePassword: true,
        activatedAt: true,
        deactivatedAt: true,
        createdAt: true,
        roles: {
          include: {
            role: { select: { id: true, code: true, name: true } },
          },
        },
        warehouses: {
          include: {
            warehouse: { select: { id: true, code: true, name: true } },
          },
        },
        _count: {
          select: {
            sessions: {
              where: { revokedAt: null, expiresAt: { gt: currentTime } },
            },
          },
        },
      },
    }),
    db.user.count({ where }),
  ]);

  const employees = users.map((u) => ({
    id: u.id,
    employeeCode: u.employeeCode,
    email: u.email,
    pendingEmail: u.pendingEmail,
    fullName: u.fullName,
    status: u.status,
    mustChangePassword: u.mustChangePassword,
    activatedAt: u.activatedAt?.toISOString() ?? null,
    deactivatedAt: u.deactivatedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    roles: u.roles.map((r) => r.role),
    warehouses: u.warehouses.map((w) => w.warehouse),
    activeSessionsCount: u._count.sessions,
  }));

  return {
    employees,
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getEmployeeById(
  actor: AuthenticatedActor,
  employeeId: string,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "employee:read" });
  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();

  const u = await db.user.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      employeeCode: true,
      email: true,
      pendingEmail: true,
      fullName: true,
      status: true,
      mustChangePassword: true,
      activatedAt: true,
      deactivatedAt: true,
      createdAt: true,
      roles: {
        include: {
          role: { select: { id: true, code: true, name: true } },
        },
      },
      warehouses: {
        include: {
          warehouse: { select: { id: true, code: true, name: true } },
        },
      },
      _count: {
        select: {
          sessions: {
            where: { revokedAt: null, expiresAt: { gt: currentTime } },
          },
        },
      },
    },
  });

  if (!u) {
    throw notFoundError("Akun karyawan tidak ditemukan.");
  }

  return {
    id: u.id,
    employeeCode: u.employeeCode,
    email: u.email,
    pendingEmail: u.pendingEmail,
    fullName: u.fullName,
    status: u.status,
    mustChangePassword: u.mustChangePassword,
    activatedAt: u.activatedAt?.toISOString() ?? null,
    deactivatedAt: u.deactivatedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    roles: u.roles.map((r) => r.role),
    warehouses: u.warehouses.map((w) => w.warehouse),
    activeSessionsCount: u._count.sessions,
  };
}

export async function listRolesAndWarehouses(
  actor: AuthenticatedActor,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "employee:read" });
  const { db } = resolveDeps(partialDeps);

  const [roles, warehouses] = await Promise.all([
    db.role.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, description: true },
    }),
    db.warehouse.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, timezone: true },
    }),
  ]);

  return { roles, warehouses };
}

export async function createEmployee(
  actor: AuthenticatedActor,
  input: CreateEmployeeInput,
  meta: RequestMeta,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "employee:create" });
  const { db, emailService, appUrl, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await enforceRateLimit(
    {
      bucketKey: `admin-create-employee:${actor.userId}`,
      maxRequests: 30,
      windowSeconds: 15 * 60,
    },
    currentTime,
    db,
  );

  const existing = await db.user.findFirst({
    where: {
      OR: [
        { employeeCode: input.employeeCode },
        { email: { equals: input.email, mode: "insensitive" } },
      ],
    },
    select: { employeeCode: true, email: true },
  });

  if (existing) {
    if (existing.employeeCode === input.employeeCode) {
      throw conflictError("ID karyawan tersebut sudah terdaftar.");
    }
    throw conflictError("Alamat email tersebut sudah digunakan.");
  }

  const uniqueRoleIds = Array.from(new Set(input.roleIds));
  const uniqueWarehouseIds = Array.from(new Set(input.warehouseIds));

  const [roleCount, warehouseCount] = await Promise.all([
    db.role.count({ where: { id: { in: uniqueRoleIds } } }),
    db.warehouse.count({
      where: { id: { in: uniqueWarehouseIds }, isActive: true },
    }),
  ]);

  if (roleCount !== uniqueRoleIds.length) {
    throw validationError("Satu atau lebih peran yang dipilih tidak valid.");
  }
  if (warehouseCount !== uniqueWarehouseIds.length) {
    throw validationError("Satu atau lebih gudang yang dipilih tidak valid.");
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    currentTime.getTime() + ACTIVATION_TTL_MINUTES * 60 * 1000,
  );

  let created: {
    id: string;
    employeeCode: string;
    email: string;
    fullName: string;
    status: string;
  };
  try {
    created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          employeeCode: input.employeeCode,
          email: input.email,
          fullName: input.fullName,
          status: "PENDING_ACTIVATION",
          roles: {
            create: uniqueRoleIds.map((roleId) => ({ roleId })),
          },
          warehouses: {
            create: uniqueWarehouseIds.map((warehouseId) => ({ warehouseId })),
          },
        },
        select: {
          id: true,
          employeeCode: true,
          email: true,
          fullName: true,
          status: true,
        },
      });

      await tx.accountToken.create({
        data: {
          userId: user.id,
          type: "ACCOUNT_ACTIVATION",
          tokenHash,
          targetEmail: user.email,
          expiresAt,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "EMPLOYEE_CREATED",
          entityType: "User",
          entityId: user.id,
          after: {
            employeeCode: user.employeeCode,
            email: user.email,
            fullName: user.fullName,
            roleIds: uniqueRoleIds,
            warehouseIds: uniqueWarehouseIds,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return user;
    });
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      throw conflictError("ID karyawan atau alamat email sudah terdaftar.");
    }
    throw err;
  }

  const activationUrl = `${appUrl}/activate?token=${encodeURIComponent(rawToken)}`;
  await emailService.send({
    to: created.email,
    subject: "SwishWMS — Aktivasi Akun Karyawan",
    text: [
      `Halo ${created.fullName},`,
      "",
      `Akun SwishWMS Anda (${created.employeeCode}) telah dibuat oleh Administrator Sistem.`,
      `Buka tautan berikut dalam ${ACTIVATION_TTL_MINUTES} menit untuk mengatur kata sandi dan mengaktifkan akun Anda:`,
      activationUrl,
    ].join("\n"),
  });

  return {
    employee: created,
    message:
      "Akun karyawan berhasil dibuat dan tautan aktivasi telah dikirim ke email terdaftar.",
  };
}

export async function updateEmployee(
  actor: AuthenticatedActor,
  employeeId: string,
  input: UpdateEmployeeInput,
  meta: RequestMeta,
  partialDeps?: Partial<EmployeeServiceDeps> & { currentSessionId?: string },
) {
  assertAuthorized(actor, { permission: "employee:update" });
  const { db, emailService, now } = resolveDeps(partialDeps);
  const currentTime = now();

  const existing = await db.user.findUnique({
    where: { id: employeeId },
    include: {
      roles: { select: { roleId: true } },
      warehouses: { select: { warehouseId: true } },
    },
  });

  if (!existing) {
    throw notFoundError("Akun karyawan tidak ditemukan.");
  }

  const emailChanged =
    Boolean(input.email) &&
    input.email !== existing.email.toLowerCase();

  if (emailChanged && input.email) {
    const conflictUser = await db.user.findFirst({
      where: {
        email: { equals: input.email, mode: "insensitive" },
        id: { not: employeeId },
      },
      select: { id: true },
    });
    if (conflictUser) {
      throw conflictError("Alamat email tersebut sudah digunakan.");
    }
  }

  const uniqueRoleIds = input.roleIds
    ? Array.from(new Set(input.roleIds))
    : undefined;
  const uniqueWarehouseIds = input.warehouseIds
    ? Array.from(new Set(input.warehouseIds))
    : undefined;

  if (uniqueRoleIds) {
    const matchedRoles = await db.role.findMany({
      where: { id: { in: uniqueRoleIds } },
      select: { id: true, code: true },
    });
    if (matchedRoles.length !== uniqueRoleIds.length) {
      throw validationError("Satu atau lebih peran tidak valid.");
    }
    if (
      employeeId === actor.userId &&
      actor.roles.includes("SYSTEM_ADMIN") &&
      !matchedRoles.some((r) => r.code === "SYSTEM_ADMIN")
    ) {
      throw forbiddenError(
        "Anda tidak dapat mencabut peran SYSTEM_ADMIN dari akun Anda sendiri.",
      );
    }
  }
  if (uniqueWarehouseIds) {
    const existingWarehouseIds = new Set(
      existing.warehouses.map((w) => w.warehouseId),
    );
    const newlyAddedWarehouseIds = uniqueWarehouseIds.filter(
      (id) => !existingWarehouseIds.has(id),
    );
    if (newlyAddedWarehouseIds.length > 0) {
      const activeCount = await db.warehouse.count({
        where: { id: { in: newlyAddedWarehouseIds }, isActive: true },
      });
      if (activeCount !== newlyAddedWarehouseIds.length) {
        throw validationError("Satu atau lebih gudang tidak valid.");
      }
    }
  }

  try {
    await db.$transaction(async (tx) => {
      if (input.fullName || emailChanged) {
        await tx.user.update({
          where: { id: employeeId },
          data: {
            ...(input.fullName ? { fullName: input.fullName } : {}),
            ...(emailChanged && input.email
              ? { email: input.email, pendingEmail: null }
              : {}),
          },
        });
      }

      if (uniqueRoleIds) {
        await tx.userRole.deleteMany({ where: { userId: employeeId } });
        await tx.userRole.createMany({
          data: uniqueRoleIds.map((roleId) => ({ userId: employeeId, roleId })),
        });
      }

      if (uniqueWarehouseIds) {
        await tx.userWarehouse.deleteMany({ where: { userId: employeeId } });
        await tx.userWarehouse.createMany({
          data: uniqueWarehouseIds.map((warehouseId) => ({
            userId: employeeId,
            warehouseId,
          })),
        });
      }

      if (emailChanged) {
        await tx.accountToken.updateMany({
          where: { userId: employeeId, usedAt: null },
          data: { usedAt: currentTime },
        });
      }

      if (emailChanged) {
        if (employeeId !== actor.userId) {
          await revokeAllUserSessions(employeeId, "EMAIL_CHANGED", {
            now: currentTime,
            db: tx,
          });
        } else if (partialDeps?.currentSessionId) {
          await revokeOtherUserSessions(
            employeeId,
            partialDeps.currentSessionId,
            "EMAIL_CHANGED",
            {
              now: currentTime,
              db: tx,
            },
          );
        }
      }

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "EMPLOYEE_UPDATED",
          entityType: "User",
          entityId: employeeId,
          before: {
            fullName: existing.fullName,
            email: existing.email,
            roleIds: existing.roles.map((r) => r.roleId),
            warehouseIds: existing.warehouses.map((w) => w.warehouseId),
          },
          after: {
            fullName: input.fullName ?? existing.fullName,
            email: emailChanged && input.email ? input.email : existing.email,
            roleIds: uniqueRoleIds ?? existing.roles.map((r) => r.roleId),
            warehouseIds:
              uniqueWarehouseIds ?? existing.warehouses.map((w) => w.warehouseId),
          },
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
      throw conflictError("Alamat email tersebut sudah digunakan.");
    }
    throw err;
  }

  if (emailChanged && input.email) {
    await emailService.send({
      to: existing.email,
      subject: "SwishWMS — Alamat Email Akun Anda Diperbarui",
      text: [
        `Halo ${input.fullName ?? existing.fullName},`,
        "",
        `Alamat email akun SwishWMS Anda (${existing.employeeCode}) telah diperbarui oleh Administrator Sistem menjadi ${input.email}.`,
      ].join("\n"),
    });
  }

  return { message: "Data karyawan berhasil diperbarui." };
}

export async function deactivateEmployee(
  actor: AuthenticatedActor,
  employeeId: string,
  meta: RequestMeta,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "employee:deactivate" });
  if (employeeId === actor.userId) {
    throw forbiddenError("Anda tidak dapat menonaktifkan akun Anda sendiri.");
  }

  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();

  const target = await db.user.findUnique({ where: { id: employeeId } });
  if (!target) {
    throw notFoundError("Akun karyawan tidak ditemukan.");
  }
  if (target.status === "DEACTIVATED") {
    throw validationError("Akun karyawan sudah berstatus nonaktif.");
  }

  await db.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({
      where: { id: employeeId, status: { not: "DEACTIVATED" } },
      data: {
        status: "DEACTIVATED",
        deactivatedAt: currentTime,
        pendingEmail: null,
      },
    });
    if (updated.count !== 1) {
      throw validationError("Akun karyawan sudah berstatus nonaktif.");
    }

    await tx.accountToken.updateMany({
      where: { userId: employeeId, usedAt: null },
      data: { usedAt: currentTime },
    });

    await revokeAllUserSessions(employeeId, "USER_DEACTIVATED", {
      now: currentTime,
      db: tx,
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "EMPLOYEE_DEACTIVATED",
        entityType: "User",
        entityId: employeeId,
        before: { status: target.status },
        after: { status: "DEACTIVATED" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return {
    message:
      "Akun karyawan dinonaktifkan dan seluruh sesi aktifnya segera dicabut.",
  };
}

export async function reactivateEmployee(
  actor: AuthenticatedActor,
  employeeId: string,
  meta: RequestMeta,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "employee:deactivate" });
  const { db, emailService, appUrl, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await enforceRateLimit(
    {
      bucketKey: `admin-reactivate-employee:${actor.userId}`,
      maxRequests: 20,
      windowSeconds: 15 * 60,
    },
    currentTime,
    db,
  );

  const target = await db.user.findUnique({ where: { id: employeeId } });
  if (!target) {
    throw notFoundError("Akun karyawan tidak ditemukan.");
  }
  if (target.status !== "DEACTIVATED") {
    throw validationError(
      "Hanya akun nonaktif yang dapat diaktifkan kembali.",
    );
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    currentTime.getTime() + ACTIVATION_TTL_MINUTES * 60 * 1000,
  );

  await db.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({
      where: { id: employeeId, status: "DEACTIVATED" },
      data: {
        status: "PENDING_ACTIVATION",
        deactivatedAt: null,
        activatedAt: null,
        pendingEmail: null,
        passwordHash: null,
        mustChangePassword: false,
      },
    });
    if (claimed.count !== 1) {
      throw validationError(
        "Hanya akun nonaktif yang dapat diaktifkan kembali.",
      );
    }

    await tx.accountToken.updateMany({
      where: {
        userId: employeeId,
        usedAt: null,
      },
      data: { usedAt: currentTime },
    });

    await tx.accountToken.create({
      data: {
        userId: employeeId,
        type: "ACCOUNT_ACTIVATION",
        tokenHash,
        targetEmail: target.email,
        expiresAt,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "EMPLOYEE_REACTIVATED",
        entityType: "User",
        entityId: employeeId,
        before: { status: target.status },
        after: { status: "PENDING_ACTIVATION" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  const activationUrl = `${appUrl}/activate?token=${encodeURIComponent(rawToken)}`;
  await emailService.send({
    to: target.email,
    subject: "SwishWMS — Aktivasi Kembali Akun Karyawan",
    text: [
      `Halo ${target.fullName},`,
      "",
      `Akun SwishWMS Anda (${target.employeeCode}) telah diaktifkan kembali oleh Administrator Sistem.`,
      `Buka tautan berikut dalam ${ACTIVATION_TTL_MINUTES} menit untuk mengatur kata sandi baru dan mengaktifkan akun Anda:`,
      activationUrl,
    ].join("\n"),
  });

  return {
    message:
      "Akun diaktifkan kembali dan tautan aktivasi telah dikirim ke email terdaftar.",
  };
}

export async function adminRecoverEmployee(
  actor: AuthenticatedActor,
  employeeId: string,
  input: AdminRecoverEmployeeInput,
  meta: RequestMeta,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "account:recover" });
  if (employeeId === actor.userId) {
    throw forbiddenError(
      "Anda tidak dapat menjalankan pemulihan admin pada akun Anda sendiri.",
    );
  }
  const { db, emailService, appUrl, now } = resolveDeps(partialDeps);
  const currentTime = now();

  await enforceRateLimit(
    {
      bucketKey: `admin-recover-employee:${actor.userId}`,
      maxRequests: 15,
      windowSeconds: 15 * 60,
    },
    currentTime,
    db,
  );

  const target = await db.user.findUnique({ where: { id: employeeId } });
  if (!target) {
    throw notFoundError("Akun karyawan tidak ditemukan.");
  }
  if (target.status === "DEACTIVATED") {
    throw validationError(
      "Akun yang dinonaktifkan tidak dapat dipulihkan dengan reset tautan.",
    );
  }

  const destinationEmail = input.newEmail ?? target.email;
  const emailChanged =
    input.newEmail !== undefined &&
    input.newEmail.toLowerCase() !== target.email.toLowerCase();

  if (emailChanged) {
    const conflict = await db.user.findFirst({
      where: {
        email: { equals: destinationEmail, mode: "insensitive" },
        id: { not: target.id },
      },
      select: { id: true },
    });
    if (conflict) {
      throw conflictError("Alamat email baru sudah digunakan oleh akun lain.");
    }
  }

  const isPending = target.status === "PENDING_ACTIVATION";
  const tokenType = isPending ? "ACCOUNT_ACTIVATION" : "PASSWORD_RESET";
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    currentTime.getTime() +
      (isPending
        ? ACTIVATION_TTL_MINUTES * 60 * 1000
        : ADMIN_RESET_TTL_MINUTES * 60 * 1000),
  );

  await db.$transaction(async (tx) => {
    // Invalidate existing password immediately so a compromised password cannot
    // re-authenticate while recovery is pending; hold any new email in pendingEmail
    // until the recovery link is redeemed.
    const updated = await tx.user.updateMany({
      where: { id: target.id, status: target.status },
      data: {
        passwordHash: null,
        pendingEmail: emailChanged ? destinationEmail : null,
      },
    });
    if (updated.count !== 1) {
      throw conflictError(
        "Status akun karyawan berubah saat pemulihan diproses. Silakan muat ulang dan coba lagi.",
      );
    }

    await tx.accountToken.updateMany({
      where: {
        userId: target.id,
        usedAt: null,
      },
      data: { usedAt: currentTime },
    });

    await tx.accountToken.create({
      data: {
        userId: target.id,
        type: tokenType,
        tokenHash,
        targetEmail: destinationEmail,
        expiresAt,
      },
    });

    await revokeAllUserSessions(target.id, "ADMIN_REVOKED", {
      now: currentTime,
      db: tx,
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "ADMIN_ACCOUNT_RECOVERY",
        entityType: "User",
        entityId: target.id,
        before: { email: target.email },
        after: emailChanged
          ? { pendingEmail: destinationEmail }
          : { email: target.email },
        metadata: {
          verificationNote: input.verificationNote,
          tokenType,
          emailChanged,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  const recoveryPath = isPending ? "/activate" : "/reset-password";
  const recoveryUrl = `${appUrl}${recoveryPath}?token=${encodeURIComponent(rawToken)}`;

  await emailService.send({
    to: destinationEmail,
    subject: "SwishWMS — Pemulihan Akun Berbantuan Administrator",
    text: [
      `Halo ${target.fullName},`,
      "",
      "Administrator Sistem telah memproses pemulihan akun SwishWMS Anda setelah verifikasi identitas.",
      `Gunakan tautan sekali pakai berikut dalam ${isPending ? ACTIVATION_TTL_MINUTES : ADMIN_RESET_TTL_MINUTES} menit untuk mengatur kata sandi baru Anda:`,
      recoveryUrl,
    ].join("\n"),
  });

  if (emailChanged) {
    await emailService.send({
      to: target.email,
      subject: "SwishWMS — Email Pemulihan Diperbarui oleh Administrator",
      text: [
        `Halo ${target.fullName},`,
        "",
        `Email terdaftar akun SwishWMS Anda telah diperbarui menjadi ${destinationEmail} melalui proses pemulihan berbantuan Administrator Sistem.`,
      ].join("\n"),
    });
  }

  return {
    message: `Tautan pemulihan telah dikirim ke ${destinationEmail} dan seluruh sesi lama telah dicabut.`,
  };
}

export async function revokeEmployeeSessions(
  actor: AuthenticatedActor,
  employeeId: string,
  meta: RequestMeta,
  partialDeps?: Partial<EmployeeServiceDeps>,
) {
  assertAuthorized(actor, { permission: "session:revoke" });
  if (employeeId === actor.userId) {
    throw forbiddenError(
      "Anda tidak dapat mencabut sesi akun Anda sendiri dari menu admin. Gunakan tombol Keluar.",
    );
  }
  const { db, now } = resolveDeps(partialDeps);
  const currentTime = now();

  const target = await db.user.findUnique({
    where: { id: employeeId },
    select: { id: true, employeeCode: true },
  });
  if (!target) {
    throw notFoundError("Akun karyawan tidak ditemukan.");
  }

  await db.$transaction(async (tx) => {
    await revokeAllUserSessions(employeeId, "ADMIN_REVOKED", {
      now: currentTime,
      db: tx,
    });
    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SESSIONS_REVOKED_BY_ADMIN",
        entityType: "User",
        entityId: employeeId,
        metadata: { targetEmployeeCode: target.employeeCode },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Seluruh sesi aktif karyawan telah dicabut." };
}
