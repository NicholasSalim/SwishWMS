import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { assertValidQtyForUom } from "@/lib/uom";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type { RequestMeta } from "@/server/http/route";
import { nextDocumentCode } from "@/server/modules/documents/sequence.service";
import {
  decimalToNumber,
  releaseReservation,
  reserveInventory,
  roundQty,
} from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  assertSeparationOfDuties,
  hasPermission,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  approveSalesOrderSchema,
  createSalesOrderSchema,
  updateSalesOrderSchema,
  type ApproveSalesOrderInput,
  type CreateSalesOrderInput,
  type ListSalesOrdersQuery,
  type SoItemInput,
  type UpdateSalesOrderInput,
} from "./outbound.schema";

function resolveAllowedWarehouseIds(
  actor: AuthenticatedActor,
  requestedWarehouseId?: string,
): string[] {
  if (requestedWarehouseId) {
    if (!hasWarehouseAccess(actor, requestedWarehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang yang dipilih.");
    }
    return [requestedWarehouseId];
  }
  return Array.from(actor.warehouseIds);
}

async function resolveSoItemsWithBaseQty(
  items: readonly SoItemInput[],
  db: PrismaClient | Prisma.TransactionClient,
) {
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      sku: true,
      name: true,
      baseUom: true,
      isActive: true,
      uomConversions: {
        select: { uomCode: true, conversionFactor: true },
      },
    },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  const seenProductIds = new Set<string>();
  return items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw validationError("Produk pada baris Sales Order tidak ditemukan.");
    }
    if (seenProductIds.has(product.id)) {
      throw validationError(
        `Produk ${product.sku} tidak boleh diduplikasi pada Sales Order yang sama.`,
      );
    }
    seenProductIds.add(product.id);
    if (!product.isActive) {
      throw validationError(
        `Produk ${product.sku} tidak aktif dan tidak dapat dipesan.`,
      );
    }

    const uomCode = item.uomCode.trim().toUpperCase();
    let factor = 1;
    if (uomCode !== product.baseUom.toUpperCase()) {
      const conv = product.uomConversions.find(
        (c) => c.uomCode.toUpperCase() === uomCode,
      );
      if (!conv) {
        throw validationError(
          `Satuan ${uomCode} tidak terdaftar untuk produk ${product.sku} (satuan dasar: ${product.baseUom}).`,
        );
      }
      factor = decimalToNumber(conv.conversionFactor);
    }

    const orderedQty = roundQty(item.orderedQty);
    assertValidQtyForUom(orderedQty, uomCode, "Jumlah pesanan");
    const orderedBaseQty = roundQty(orderedQty * factor);
    assertValidQtyForUom(
      orderedBaseQty,
      product.baseUom,
      "Jumlah pesanan (satuan dasar)",
    );

    return {
      productId: product.id,
      uomCode,
      orderedQty,
      orderedBaseQty,
      unitPrice: item.unitPrice ?? null,
      notes: item.notes ?? null,
    };
  });
}

interface ReserveAllocationSummary {
  totalReservedNow: number;
  fullyReserved: boolean;
  shortages: Array<{
    productId: string;
    sku: string;
    name: string;
    neededQty: number;
    availableQty: number;
  }>;
}

async function lockSalesOrderRow(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<void> {
  if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "sales_orders"
      WHERE "id" = ${id}
      FOR UPDATE
    `;
  }
}

/**
 * Allocates and reserves AVAILABLE stock in STORAGE locations (FIFO by oldest balance
 * updatedAt, then location code) for all unreserved remainders of a Sales Order's items.
 * Locks candidate balance rows deterministically inside the transaction to prevent races.
 */
async function allocateAndReserveOrderItems(
  tx: Prisma.TransactionClient,
  params: {
    salesOrderId: string;
    warehouseId: string;
    actorId: string;
    allowPartial: boolean;
    batchKey: string;
    items: Array<{
      id: string;
      productId: string;
      orderedBaseQty: Prisma.Decimal | number | string;
      reservedBaseQty: Prisma.Decimal | number | string;
      dispatchedBaseQty: Prisma.Decimal | number | string;
      product: { id: string; sku: string; name: string; baseUom: string };
    }>;
  },
): Promise<ReserveAllocationSummary> {
  const shortages: ReserveAllocationSummary["shortages"] = [];
  let totalReservedNow = 0;

  // Lock candidate STORAGE AVAILABLE balances deterministically by id ASC when raw SQL
  // is available so concurrent reservations never plan from stale availability.
  const productIds = Array.from(new Set(params.items.map((i) => i.productId)));
  if (
    productIds.length > 0 &&
    "$queryRaw" in tx &&
    typeof tx.$queryRaw === "function"
  ) {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT b."id"
      FROM "inventory_balances" b
      INNER JOIN "locations" l ON l."id" = b."location_id"
      WHERE b."warehouse_id" = ${params.warehouseId}
        AND b."product_id" = ANY(${productIds})
        AND b."status" = 'AVAILABLE'::"StockStatus"
        AND b."qty_on_hand" > 0
        AND l."is_active" = true
        AND l."type" = 'STORAGE'::"LocationType"
      ORDER BY b."id" ASC
      FOR UPDATE OF b
    `;
  }

  const storageBalances = await tx.inventoryBalance.findMany({
    where: {
      warehouseId: params.warehouseId,
      productId: { in: productIds },
      status: "AVAILABLE",
      qtyOnHand: { gt: 0 },
      location: { isActive: true, type: "STORAGE" },
    },
    orderBy: [{ updatedAt: "asc" }, { location: { code: "asc" } }, { id: "asc" }],
    select: {
      id: true,
      locationId: true,
      productId: true,
      qtyOnHand: true,
      qtyReserved: true,
    },
  });

  // Mutable working pool per (productId -> list of { locationId, available })
  const poolByProduct = new Map<
    string,
    Array<{ locationId: string; available: number }>
  >();

  for (const bal of storageBalances) {
    const avail = roundQty(
      Math.max(0, decimalToNumber(bal.qtyOnHand) - decimalToNumber(bal.qtyReserved)),
    );
    if (avail <= 0) continue;
    const list = poolByProduct.get(bal.productId) ?? [];
    list.push({ locationId: bal.locationId, available: avail });
    poolByProduct.set(bal.productId, list);
  }

  const plannedChunks: Array<{
    itemId: string;
    productId: string;
    locationId: string;
    qty: number;
  }> = [];
  const itemAddedReserve = new Map<string, number>();

  // Account for in-flight picked-but-not-yet-dispatched quantities on active Delivery Orders
  // so picking (which frees SalesOrderItem.reservedBaseQty) cannot be re-reserved or over-dispatched.
  const inFlightPickedBySoItem = new Map<string, number>();
  const soItemIds = params.items.map((i) => i.id);
  if (
    soItemIds.length > 0 &&
    "deliveryOrderItem" in tx &&
    tx.deliveryOrderItem &&
    typeof tx.deliveryOrderItem.findMany === "function"
  ) {
    const activeDoItems = await tx.deliveryOrderItem.findMany({
      where: {
        salesOrderItemId: { in: soItemIds },
        deliveryOrder: { status: { not: "CANCELLED" } },
      },
      select: {
        salesOrderItemId: true,
        pickedBaseQty: true,
        dispatchedBaseQty: true,
      },
    });
    for (const di of activeDoItems) {
      const inFlight = roundQty(
        Math.max(
          0,
          decimalToNumber(di.pickedBaseQty) -
            decimalToNumber(di.dispatchedBaseQty),
        ),
      );
      if (inFlight > 0) {
        inFlightPickedBySoItem.set(
          di.salesOrderItemId,
          roundQty((inFlightPickedBySoItem.get(di.salesOrderItemId) ?? 0) + inFlight),
        );
      }
    }
  }

  for (const item of params.items) {
    const ordered = decimalToNumber(item.orderedBaseQty);
    const reserved = decimalToNumber(item.reservedBaseQty);
    const dispatched = decimalToNumber(item.dispatchedBaseQty);
    const inFlight = inFlightPickedBySoItem.get(item.id) ?? 0;
    const needed = roundQty(
      Math.max(0, ordered - dispatched - reserved - inFlight),
    );
    if (needed <= 0) continue;

    const bins = poolByProduct.get(item.productId) ?? [];
    let remaining = needed;
    let allocatedForItem = 0;

    for (const bin of bins) {
      if (remaining <= 0) break;
      if (bin.available <= 0) continue;
      const take = roundQty(Math.min(remaining, bin.available));
      if (take <= 0) continue;
      bin.available = roundQty(bin.available - take);
      remaining = roundQty(remaining - take);
      allocatedForItem = roundQty(allocatedForItem + take);
      plannedChunks.push({
        itemId: item.id,
        productId: item.productId,
        locationId: bin.locationId,
        qty: take,
      });
    }

    if (allocatedForItem > 0) {
      itemAddedReserve.set(
        item.id,
        roundQty((itemAddedReserve.get(item.id) ?? 0) + allocatedForItem),
      );
      totalReservedNow = roundQty(totalReservedNow + allocatedForItem);
    }

    if (remaining > 0) {
      shortages.push({
        productId: item.productId,
        sku: item.product.sku,
        name: item.product.name,
        neededQty: needed,
        availableQty: allocatedForItem,
      });
    }
  }

  if (!params.allowPartial && shortages.length > 0) {
    const details = shortages
      .map(
        (s) =>
          `${s.sku} (butuh ${s.neededQty}, tersedia ${s.availableQty})`,
      )
      .join("; ");
    throw validationError(
      `Stok tersedia di lokasi penyimpanan tidak mencukupi: ${details}. Aktifkan reservasi parsial jika ingin melanjutkan sebagian.`,
    );
  }

  // Execute reservations atomically under row-level locks via reserveInventory
  for (const [idx, chunk] of plannedChunks.entries()) {
    await reserveInventory(
      {
        warehouseId: params.warehouseId,
        locationId: chunk.locationId,
        productId: chunk.productId,
        referenceType: "SALES_ORDER_ITEM",
        referenceId: chunk.itemId,
        qty: chunk.qty,
        idempotencyKey: `so-res:${params.salesOrderId}:${chunk.itemId}:${chunk.locationId}:${params.batchKey}:${idx}`,
        actorId: params.actorId,
      },
      tx,
    );
  }

  // Update each item's reservedBaseQty projection
  for (const [itemId, addedQty] of itemAddedReserve.entries()) {
    await tx.salesOrderItem.update({
      where: { id: itemId },
      data: {
        reservedBaseQty: { increment: addedQty },
      },
    });
  }

  return {
    totalReservedNow,
    fullyReserved: shortages.length === 0,
    shortages,
  };
}

export async function listSalesOrders(
  actor: AuthenticatedActor,
  query: Partial<ListSalesOrdersQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "so:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      salesOrders: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.SalesOrderWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { customerPoRef: { contains: query.search, mode: "insensitive" } },
            { customer: { code: { contains: query.search, mode: "insensitive" } } },
            { customer: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.salesOrder.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        customer: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, employeeCode: true, fullName: true } },
        approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
        items: {
          select: {
            orderedBaseQty: true,
            reservedBaseQty: true,
            dispatchedBaseQty: true,
          },
        },
        _count: { select: { items: true } },
      },
    }),
    db.salesOrder.count({ where }),
  ]);

  return {
    salesOrders: rows.map((row) => {
      let totalOrderedBase = 0;
      let totalReservedBase = 0;
      let totalDispatchedBase = 0;
      for (const it of row.items) {
        totalOrderedBase = roundQty(totalOrderedBase + decimalToNumber(it.orderedBaseQty));
        totalReservedBase = roundQty(totalReservedBase + decimalToNumber(it.reservedBaseQty));
        totalDispatchedBase = roundQty(
          totalDispatchedBase + decimalToNumber(it.dispatchedBaseQty),
        );
      }
      return {
        id: row.id,
        code: row.code,
        status: row.status,
        expectedDate: row.expectedDate,
        customerPoRef: row.customerPoRef,
        notes: row.notes,
        warehouse: row.warehouse,
        customer: row.customer,
        createdBy: row.createdBy,
        approvedBy: row.approvedBy,
        approvedAt: row.approvedAt,
        cancelledAt: row.cancelledAt,
        createdAt: row.createdAt,
        itemCount: row._count.items,
        totalOrderedBase,
        totalReservedBase,
        totalDispatchedBase,
      };
    }),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getSalesOrderById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "so:read" });

  const so = await db.salesOrder.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      customer: {
        select: {
          id: true,
          code: true,
          name: true,
          contactName: true,
          phone: true,
          address: true,
        },
      },
      createdBy: { select: { id: true, employeeCode: true, fullName: true } },
      approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              baseUom: true,
              uomConversions: {
                select: { uomCode: true, conversionFactor: true },
              },
            },
          },
        },
      },
    },
  });

  if (!so) {
    throw notFoundError("Sales Order tidak ditemukan.");
  }

  if (!hasWarehouseAccess(actor, so.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Sales Order ini.");
  }

  const productIds = Array.from(new Set(so.items.map((i) => i.productId)));
  const itemIds = so.items.map((i) => i.id);

  // Compute live available stock in STORAGE locations for each product in this warehouse
  const [storageBalances, reservations] = await Promise.all([
    productIds.length > 0
      ? db.inventoryBalance.findMany({
          where: {
            warehouseId: so.warehouseId,
            productId: { in: productIds },
            status: "AVAILABLE",
            qtyOnHand: { gt: 0 },
            location: { isActive: true, type: "STORAGE" },
          },
          select: {
            productId: true,
            qtyOnHand: true,
            qtyReserved: true,
          },
        })
      : [],
    itemIds.length > 0
      ? db.inventoryReservation.findMany({
          where: {
            referenceType: "SALES_ORDER_ITEM",
            referenceId: { in: itemIds },
          },
          orderBy: [{ status: "asc" }, { createdAt: "asc" }],
          include: {
            location: { select: { id: true, code: true, name: true, type: true } },
            product: { select: { id: true, sku: true, name: true, baseUom: true } },
          },
        })
      : [],
  ]);

  const availableByProduct = new Map<string, number>();
  for (const bal of storageBalances) {
    const avail = roundQty(
      Math.max(0, decimalToNumber(bal.qtyOnHand) - decimalToNumber(bal.qtyReserved)),
    );
    availableByProduct.set(
      bal.productId,
      roundQty((availableByProduct.get(bal.productId) ?? 0) + avail),
    );
  }

  return {
    id: so.id,
    code: so.code,
    status: so.status,
    expectedDate: so.expectedDate,
    customerPoRef: so.customerPoRef,
    notes: so.notes,
    warehouse: so.warehouse,
    customer: so.customer,
    createdBy: so.createdBy,
    approvedBy: so.approvedBy,
    approvedAt: so.approvedAt,
    cancelledAt: so.cancelledAt,
    createdAt: so.createdAt,
    updatedAt: so.updatedAt,
    items: so.items.map((item) => {
      const orderedBaseQty = decimalToNumber(item.orderedBaseQty);
      const reservedBaseQty = decimalToNumber(item.reservedBaseQty);
      const dispatchedBaseQty = decimalToNumber(item.dispatchedBaseQty);
      const unreservedBaseQty = roundQty(
        Math.max(0, orderedBaseQty - dispatchedBaseQty - reservedBaseQty),
      );
      return {
        id: item.id,
        product: item.product,
        uomCode: item.uomCode,
        orderedQty: decimalToNumber(item.orderedQty),
        orderedBaseQty,
        reservedBaseQty,
        dispatchedBaseQty,
        unreservedBaseQty,
        liveAvailableBaseQty: availableByProduct.get(item.productId) ?? 0,
        unitPrice: item.unitPrice !== null ? decimalToNumber(item.unitPrice) : null,
        notes: item.notes,
      };
    }),
    reservations: reservations.map((r) => ({
      id: r.id,
      referenceId: r.referenceId,
      status: r.status,
      qty: decimalToNumber(r.qty),
      location: r.location,
      product: r.product,
      releasedAt: r.releasedAt,
      createdAt: r.createdAt,
    })),
  };
}

async function assertSufficientStorageStock(
  warehouseId: string,
  items: Array<{ productId: string; orderedBaseQty: number }>,
  db: PrismaClient,
): Promise<void> {
  const requestedByProduct = new Map<string, number>();
  for (const it of items) {
    requestedByProduct.set(
      it.productId,
      roundQty((requestedByProduct.get(it.productId) ?? 0) + it.orderedBaseQty),
    );
  }
  const productIds = Array.from(requestedByProduct.keys());
  if (productIds.length === 0) return;

  const balances = await db.inventoryBalance.findMany({
    where: {
      warehouseId,
      productId: { in: productIds },
      status: "AVAILABLE",
      qtyOnHand: { gt: 0 },
      location: { isActive: true, type: "STORAGE" },
    },
    select: { productId: true, qtyOnHand: true, qtyReserved: true },
  });

  const availByProduct = new Map<string, number>();
  for (const b of balances) {
    const avail = roundQty(
      Math.max(0, decimalToNumber(b.qtyOnHand) - decimalToNumber(b.qtyReserved)),
    );
    availByProduct.set(
      b.productId,
      roundQty((availByProduct.get(b.productId) ?? 0) + avail),
    );
  }

  const shortages: Array<{ productId: string; requested: number; available: number }> =
    [];
  for (const [productId, requested] of requestedByProduct.entries()) {
    const available = availByProduct.get(productId) ?? 0;
    if (requested > available) {
      shortages.push({ productId, requested, available });
    }
  }

  if (shortages.length > 0) {
    const products = await db.product.findMany({
      where: { id: { in: shortages.map((s) => s.productId) } },
      select: { id: true, sku: true, baseUom: true },
    });
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const detailText = shortages
      .map((s) => {
        const p = prodMap.get(s.productId);
        const label = p ? `${p.sku}` : s.productId;
        const uom = p ? ` ${p.baseUom}` : "";
        return `${label} (dipesan ${s.requested}${uom}, tersedia ${s.available}${uom})`;
      })
      .join("; ");
    throw validationError(
      `Jumlah pesanan melebihi stok tersedia di lokasi penyimpanan: ${detailText}.`,
    );
  }
}

export async function createSalesOrder(
  actor: AuthenticatedActor,
  rawInput: CreateSalesOrderInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createSalesOrderSchema.parse(rawInput);
  assertAuthorized(actor, {
    permission: "so:manage",
    warehouseId: input.warehouseId,
  });

  const [warehouse, customer] = await Promise.all([
    db.warehouse.findUnique({
      where: { id: input.warehouseId },
      select: { id: true, code: true, timezone: true, isActive: true },
    }),
    db.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, code: true, name: true, isActive: true },
    }),
  ]);

  if (!warehouse || !warehouse.isActive) {
    throw validationError("Gudang tidak ditemukan atau tidak aktif.");
  }
  if (!customer || !customer.isActive) {
    throw validationError("Pelanggan tidak ditemukan atau tidak aktif.");
  }

  const resolvedItems = await resolveSoItemsWithBaseQty(input.items, db);
  await assertSufficientStorageStock(warehouse.id, resolvedItems, db);

  const created = await db.$transaction(async (tx) => {
    const seq = await nextDocumentCode(
      {
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        prefix: "SO",
        timeZone: warehouse.timezone,
      },
      tx,
    );

    const so = await tx.salesOrder.create({
      data: {
        code: seq.code,
        warehouseId: warehouse.id,
        customerId: customer.id,
        status: "DRAFT",
        expectedDate:
          input.expectedDate && input.expectedDate !== ""
            ? new Date(input.expectedDate)
            : null,
        customerPoRef: input.customerPoRef || null,
        notes: input.notes || null,
        createdById: actor.userId,
        items: {
          create: resolvedItems,
        },
      },
      select: {
        id: true,
        code: true,
        status: true,
        warehouseId: true,
        customerId: true,
        createdAt: true,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SALES_ORDER_CREATED",
        entityType: "SalesOrder",
        entityId: so.id,
        warehouseId: warehouse.id,
        after: {
          code: so.code,
          customerId: customer.id,
          itemCount: resolvedItems.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return so;
  });

  return created;
}

export async function updateSalesOrder(
  actor: AuthenticatedActor,
  id: string,
  rawInput: UpdateSalesOrderInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = updateSalesOrderSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "so:manage" });

  const existing = await db.salesOrder.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      warehouseId: true,
      customerId: true,
      status: true,
      expectedDate: true,
      customerPoRef: true,
      notes: true,
    },
  });

  if (!existing) {
    throw notFoundError("Sales Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Sales Order ini.");
  }
  if (existing.status !== "DRAFT") {
    throw validationError(
      "Hanya Sales Order berstatus DRAFT yang dapat diubah.",
    );
  }

  if (input.customerId && input.customerId !== existing.customerId) {
    const customer = await db.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, isActive: true },
    });
    if (!customer || !customer.isActive) {
      throw validationError("Pelanggan tidak ditemukan atau tidak aktif.");
    }
  }

  const resolvedItems = input.items
    ? await resolveSoItemsWithBaseQty(input.items, db)
    : null;
  if (resolvedItems) {
    await assertSufficientStorageStock(existing.warehouseId, resolvedItems, db);
  }

  const updated = await db.$transaction(async (tx) => {
    await lockSalesOrderRow(tx, id);
    const current = await tx.salesOrder.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!current || current.status !== "DRAFT") {
      throw validationError(
        "Hanya Sales Order berstatus DRAFT yang dapat diubah.",
      );
    }

    if (resolvedItems) {
      await tx.salesOrderItem.deleteMany({
        where: { salesOrderId: id },
      });
    }

    const so = await tx.salesOrder.update({
      where: { id },
      data: {
        // Track the last editor of a DRAFT SO as the preparer for SoD enforcement
        // (full creator/editor history is preserved in audit_logs).
        createdById: actor.userId,
        ...(input.customerId ? { customerId: input.customerId } : {}),
        ...(input.expectedDate !== undefined
          ? {
              expectedDate:
                input.expectedDate && input.expectedDate !== ""
                  ? new Date(input.expectedDate)
                  : null,
            }
          : {}),
        ...(input.customerPoRef !== undefined
          ? { customerPoRef: input.customerPoRef || null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        ...(resolvedItems ? { items: { create: resolvedItems } } : {}),
      },
      select: { id: true, code: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SALES_ORDER_UPDATED",
        entityType: "SalesOrder",
        entityId: so.id,
        warehouseId: existing.warehouseId,
        before: {
          customerId: existing.customerId,
          expectedDate: existing.expectedDate,
          customerPoRef: existing.customerPoRef,
          notes: existing.notes,
        },
        after: {
          customerId: input.customerId ?? existing.customerId,
          expectedDate:
            input.expectedDate !== undefined
              ? input.expectedDate
              : existing.expectedDate,
          customerPoRef:
            input.customerPoRef !== undefined
              ? input.customerPoRef
              : existing.customerPoRef,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          itemsReplaced: resolvedItems !== null,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return so;
  });

  return updated;
}

export async function approveSalesOrder(
  actor: AuthenticatedActor,
  id: string,
  rawInput: Partial<ApproveSalesOrderInput> | undefined,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = approveSalesOrderSchema.parse(rawInput ?? {});
  assertAuthorized(actor, { permission: "so:approve" });

  const existing = await db.salesOrder.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: {
            select: { id: true, sku: true, name: true, baseUom: true },
          },
        },
      },
    },
  });

  if (!existing) {
    throw notFoundError("Sales Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Sales Order ini.");
  }
  if (existing.status !== "DRAFT") {
    throw validationError(
      "Hanya Sales Order berstatus DRAFT yang dapat disetujui.",
    );
  }
  assertSeparationOfDuties(actor.userId, existing.createdById, "Sales Order");
  if (existing.items.length === 0) {
    throw validationError(
      "Sales Order tanpa baris produk tidak dapat disetujui.",
    );
  }

  const result = await db.$transaction(async (tx) => {
    await lockSalesOrderRow(tx, id);

    const lockedSo = await tx.salesOrder.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            product: {
              select: { id: true, sku: true, name: true, baseUom: true },
            },
          },
        },
      },
    });

    if (!lockedSo || lockedSo.status !== "DRAFT") {
      throw validationError(
        "Sales Order sudah diproses oleh permintaan lain.",
      );
    }
    assertSeparationOfDuties(actor.userId, lockedSo.createdById, "Sales Order");
    if (lockedSo.items.length === 0) {
      throw validationError(
        "Sales Order tanpa baris produk tidak dapat disetujui.",
      );
    }

    const claimed = await tx.salesOrder.updateMany({
      where: { id, status: "DRAFT" },
      data: {
        status: "APPROVED",
        approvedById: actor.userId,
        approvedAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      throw validationError(
        "Sales Order sudah diproses oleh permintaan lain.",
      );
    }

    const reservation = await allocateAndReserveOrderItems(tx, {
      salesOrderId: lockedSo.id,
      warehouseId: lockedSo.warehouseId,
      actorId: actor.userId,
      allowPartial: input.allowPartial,
      batchKey: "approve",
      items: lockedSo.items,
    });

    const so = await tx.salesOrder.findUnique({
      where: { id },
      select: { id: true, code: true, status: true, approvedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SALES_ORDER_APPROVED",
        entityType: "SalesOrder",
        entityId: existing.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status },
        after: {
          status: "APPROVED",
          approvedById: actor.userId,
          allowPartial: input.allowPartial,
          totalReservedNow: reservation.totalReservedNow,
          fullyReserved: reservation.fullyReserved,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { salesOrder: so!, reservation };
  });

  return result;
}

export async function reserveSalesOrderStock(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  if (
    !hasPermission(actor, "so:manage") &&
    !hasPermission(actor, "so:approve") &&
    !hasPermission(actor, "do:manage")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk mencadangkan stok Sales Order.",
    );
  }

  const existing = await db.salesOrder.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: {
            select: { id: true, sku: true, name: true, baseUom: true },
          },
        },
      },
    },
  });

  if (!existing) {
    throw notFoundError("Sales Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Sales Order ini.");
  }
  if (
    existing.status !== "APPROVED" &&
    existing.status !== "PARTIALLY_FULFILLED"
  ) {
    throw validationError(
      "Reservasi stok tambahan hanya dapat dilakukan pada Sales Order berstatus APPROVED atau PARTIALLY_FULFILLED.",
    );
  }

  const hasRemaining = existing.items.some((item) => {
    const rem = roundQty(
      decimalToNumber(item.orderedBaseQty) -
        decimalToNumber(item.dispatchedBaseQty) -
        decimalToNumber(item.reservedBaseQty),
    );
    return rem > 0;
  });

  if (!hasRemaining) {
    throw validationError(
      "Seluruh jumlah pesanan pada Sales Order ini sudah dicadangkan atau dikirim.",
    );
  }

  const batchKey = `res-${randomUUID().replace(/-/g, "").slice(0, 12)}`;

  const reservation = await db.$transaction(async (tx) => {
    await lockSalesOrderRow(tx, id);

    const lockedSo = await tx.salesOrder.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            product: {
              select: { id: true, sku: true, name: true, baseUom: true },
            },
          },
        },
      },
    });

    if (
      !lockedSo ||
      (lockedSo.status !== "APPROVED" &&
        lockedSo.status !== "PARTIALLY_FULFILLED")
    ) {
      throw validationError(
        "Reservasi stok tambahan hanya dapat dilakukan pada Sales Order berstatus APPROVED atau PARTIALLY_FULFILLED.",
      );
    }

    const stillHasRemaining = lockedSo.items.some((item) => {
      const rem = roundQty(
        decimalToNumber(item.orderedBaseQty) -
          decimalToNumber(item.dispatchedBaseQty) -
          decimalToNumber(item.reservedBaseQty),
      );
      return rem > 0;
    });
    if (!stillHasRemaining) {
      throw validationError(
        "Seluruh jumlah pesanan pada Sales Order ini sudah dicadangkan atau dikirim.",
      );
    }

    const summary = await allocateAndReserveOrderItems(tx, {
      salesOrderId: lockedSo.id,
      warehouseId: lockedSo.warehouseId,
      actorId: actor.userId,
      allowPartial: true,
      batchKey,
      items: lockedSo.items,
    });

    if (summary.totalReservedNow <= 0) {
      throw validationError(
        "Tidak ada stok tersedia tambahan di lokasi penyimpanan yang dapat dicadangkan saat ini.",
      );
    }

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SALES_ORDER_STOCK_RESERVED",
        entityType: "SalesOrder",
        entityId: existing.id,
        warehouseId: existing.warehouseId,
        after: {
          totalReservedNow: summary.totalReservedNow,
          fullyReserved: summary.fullyReserved,
          shortageCount: summary.shortages.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return summary;
  });

  return { id: existing.id, code: existing.code, reservation };
}

export async function cancelSalesOrder(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  if (
    !hasPermission(actor, "so:manage") &&
    !hasPermission(actor, "so:approve")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk membatalkan Sales Order.",
    );
  }

  const existing = await db.salesOrder.findUnique({
    where: { id },
    include: {
      items: {
        select: {
          id: true,
          dispatchedBaseQty: true,
          reservedBaseQty: true,
        },
      },
    },
  });

  if (!existing) {
    throw notFoundError("Sales Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Sales Order ini.");
  }
  if (existing.status !== "DRAFT" && existing.status !== "APPROVED") {
    throw validationError(
      "Sales Order yang sudah dipenuhi sebagian/penuh atau sudah dibatalkan tidak dapat dibatalkan.",
    );
  }
  if (existing.status === "APPROVED" && !hasPermission(actor, "so:approve")) {
    throw forbiddenError(
      "Hanya pengguna dengan izin persetujuan Sales Order (so:approve) yang dapat membatalkan Sales Order yang sudah disetujui.",
    );
  }

  const hasDispatched = existing.items.some(
    (item) => decimalToNumber(item.dispatchedBaseQty) > 0,
  );
  if (hasDispatched) {
    throw validationError(
      "Sales Order yang sudah memiliki barang terkirim tidak dapat dibatalkan.",
    );
  }

  const cancelled = await db.$transaction(async (tx) => {
    await lockSalesOrderRow(tx, id);

    const lockedSo = await tx.salesOrder.findUnique({
      where: { id },
      include: {
        items: {
          select: {
            id: true,
            dispatchedBaseQty: true,
            reservedBaseQty: true,
          },
        },
      },
    });

    if (
      !lockedSo ||
      (lockedSo.status !== "DRAFT" && lockedSo.status !== "APPROVED")
    ) {
      throw validationError(
        "Sales Order yang sudah dipenuhi sebagian/penuh atau sudah dibatalkan tidak dapat dibatalkan.",
      );
    }
    if (lockedSo.status === "APPROVED" && !hasPermission(actor, "so:approve")) {
      throw forbiddenError(
        "Hanya pengguna dengan izin persetujuan Sales Order (so:approve) yang dapat membatalkan Sales Order yang sudah disetujui.",
      );
    }

    if (
      lockedSo.items.some((item) => decimalToNumber(item.dispatchedBaseQty) > 0)
    ) {
      throw validationError(
        "Sales Order yang sudah memiliki barang terkirim tidak dapat dibatalkan.",
      );
    }

    if (
      tx.deliveryOrder &&
      typeof tx.deliveryOrder.count === "function"
    ) {
      const activeDoCount = await tx.deliveryOrder.count({
        where: {
          salesOrderId: id,
          status: { not: "CANCELLED" },
        },
      });
      if (activeDoCount > 0) {
        throw validationError(
          "Sales Order masih memiliki Delivery Order aktif. Batalkan Delivery Order terlebih dahulu.",
        );
      }
    }

    const itemIds = lockedSo.items.map((i) => i.id);
    let releasedCount = 0;

    if (itemIds.length > 0) {
      const activeReservations = await tx.inventoryReservation.findMany({
        where: {
          referenceType: "SALES_ORDER_ITEM",
          referenceId: { in: itemIds },
          status: "ACTIVE",
        },
        select: { id: true },
      });

      for (const res of activeReservations) {
        await releaseReservation(res.id, "CANCELLED", tx);
        releasedCount += 1;
      }

      await tx.salesOrderItem.updateMany({
        where: { salesOrderId: id },
        data: { reservedBaseQty: 0 },
      });
    }

    const so = await tx.salesOrder.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
      },
      select: { id: true, code: true, status: true, cancelledAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SALES_ORDER_CANCELLED",
        entityType: "SalesOrder",
        entityId: so.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status },
        after: { status: so.status, releasedReservations: releasedCount },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return so;
  });

  return cancelled;
}
