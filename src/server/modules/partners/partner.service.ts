import type { PrismaClient } from "@prisma/client";
import { conflictError, notFoundError } from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type { RequestMeta } from "@/server/http/route";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import type {
  CreatePartnerInput,
  ListPartnersQuery,
  PartnerKind,
  TogglePartnerActiveInput,
  UpdatePartnerInput,
} from "./partner.schema";

const PARTNER_META: Record<
  PartnerKind,
  {
    entityType: "Supplier" | "Customer";
    actionPrefix: "SUPPLIER" | "CUSTOMER";
    labelId: string;
  }
> = {
  supplier: {
    entityType: "Supplier",
    actionPrefix: "SUPPLIER",
    labelId: "Pemasok",
  },
  customer: {
    entityType: "Customer",
    actionPrefix: "CUSTOMER",
    labelId: "Pelanggan",
  },
};

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  );
}

interface PartnerRow {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  createdAt: Date;
}

function serializePartner(row: PartnerRow) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    contactName: row.contactName,
    email: row.email,
    phone: row.phone,
    address: row.address,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

interface PartnerDelegate {
  findMany(args: {
    where: Record<string, unknown>;
    orderBy: Array<{ code: "asc" | "desc" }>;
    skip: number;
    take: number;
  }): Promise<PartnerRow[]>;
  count(args: { where: Record<string, unknown> }): Promise<number>;
  findUnique(args: {
    where: { id: string } | { code: string };
    select?: { id: true };
  }): Promise<PartnerRow | null>;
  create(args: {
    data: {
      code: string;
      name: string;
      contactName: string | null;
      email: string | null;
      phone: string | null;
      address: string | null;
      isActive: boolean;
    };
  }): Promise<PartnerRow>;
  update(args: {
    where: { id: string };
    data: Partial<{
      name: string;
      contactName: string | null;
      email: string | null;
      phone: string | null;
      address: string | null;
      isActive: boolean;
    }>;
  }): Promise<PartnerRow>;
}

function getDelegate(
  db: Pick<PrismaClient, "supplier" | "customer">,
  kind: PartnerKind,
): PartnerDelegate {
  return (kind === "supplier"
    ? db.supplier
    : db.customer) as unknown as PartnerDelegate;
}

export async function listPartners(
  actor: AuthenticatedActor,
  kind: PartnerKind,
  query: Partial<ListPartnersQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:read" });

  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  const where = {
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" as const } },
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
              contactName: {
                contains: query.search,
                mode: "insensitive" as const,
              },
            },
            { email: { contains: query.search, mode: "insensitive" as const } },
            { phone: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const delegate = getDelegate(db, kind);
  const [rows, total] = await Promise.all([
    delegate.findMany({
      where,
      orderBy: [{ code: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    delegate.count({ where }),
  ]);

  return {
    items: rows.map(serializePartner),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getPartnerById(
  actor: AuthenticatedActor,
  kind: PartnerKind,
  partnerId: string,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:read" });
  const row = await getDelegate(db, kind).findUnique({
    where: { id: partnerId },
  });
  if (!row) {
    throw notFoundError(`${PARTNER_META[kind].labelId} tidak ditemukan.`);
  }
  return serializePartner(row);
}

export async function createPartner(
  actor: AuthenticatedActor,
  kind: PartnerKind,
  input: CreatePartnerInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });
  const info = PARTNER_META[kind];

  const existing = await getDelegate(db, kind).findUnique({
    where: { code: input.code },
    select: { id: true },
  });
  if (existing) {
    throw conflictError(
      `Kode ${info.labelId.toLowerCase()} tersebut sudah terdaftar.`,
    );
  }

  try {
    const created = await db.$transaction(async (tx) => {
      const record = await getDelegate(tx, kind).create({
        data: {
          code: input.code,
          name: input.name,
          contactName: input.contactName ?? null,
          email: input.email ?? null,
          phone: input.phone ?? null,
          address: input.address ?? null,
          isActive: true,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: `${info.actionPrefix}_CREATED`,
          entityType: info.entityType,
          entityId: record.id,
          after: {
            code: record.code,
            name: record.name,
            contactName: record.contactName,
            email: record.email,
            phone: record.phone,
            address: record.address,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return record;
    });

    return {
      item: serializePartner(created),
      message: `${info.labelId} berhasil dibuat.`,
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw conflictError(
        `Kode ${info.labelId.toLowerCase()} tersebut sudah terdaftar.`,
      );
    }
    throw err;
  }
}

export async function updatePartner(
  actor: AuthenticatedActor,
  kind: PartnerKind,
  partnerId: string,
  input: UpdatePartnerInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });
  const info = PARTNER_META[kind];

  const existing = await getDelegate(db, kind).findUnique({
    where: { id: partnerId },
  });
  if (!existing) {
    throw notFoundError(`${info.labelId} tidak ditemukan.`);
  }

  const nextName = input.name ?? existing.name;
  const nextContactName =
    input.contactName !== undefined ? input.contactName : existing.contactName;
  const nextEmail = input.email !== undefined ? input.email : existing.email;
  const nextPhone = input.phone !== undefined ? input.phone : existing.phone;
  const nextAddress =
    input.address !== undefined ? input.address : existing.address;

  await db.$transaction(async (tx) => {
    await getDelegate(tx, kind).update({
      where: { id: partnerId },
      data: {
        name: nextName,
        contactName: nextContactName,
        email: nextEmail,
        phone: nextPhone,
        address: nextAddress,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: `${info.actionPrefix}_UPDATED`,
        entityType: info.entityType,
        entityId: partnerId,
        before: {
          name: existing.name,
          contactName: existing.contactName,
          email: existing.email,
          phone: existing.phone,
          address: existing.address,
        },
        after: {
          name: nextName,
          contactName: nextContactName,
          email: nextEmail,
          phone: nextPhone,
          address: nextAddress,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: `Data ${info.labelId.toLowerCase()} berhasil diperbarui.` };
}

export async function setPartnerActive(
  actor: AuthenticatedActor,
  kind: PartnerKind,
  partnerId: string,
  input: TogglePartnerActiveInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });
  const info = PARTNER_META[kind];

  const existing = await getDelegate(db, kind).findUnique({
    where: { id: partnerId },
  });
  if (!existing) {
    throw notFoundError(`${info.labelId} tidak ditemukan.`);
  }
  if (existing.isActive === input.isActive) {
    return {
      message: input.isActive
        ? `${info.labelId} sudah aktif.`
        : `${info.labelId} sudah nonaktif.`,
    };
  }

  await db.$transaction(async (tx) => {
    await getDelegate(tx, kind).update({
      where: { id: partnerId },
      data: { isActive: input.isActive },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: input.isActive
          ? `${info.actionPrefix}_REACTIVATED`
          : `${info.actionPrefix}_DEACTIVATED`,
        entityType: info.entityType,
        entityId: partnerId,
        before: { isActive: existing.isActive },
        after: { isActive: input.isActive },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return {
    message: input.isActive
      ? `${info.labelId} berhasil diaktifkan kembali.`
      : `${info.labelId} berhasil dinonaktifkan.`,
  };
}
