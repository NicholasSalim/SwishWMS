import type { Prisma, PrismaClient, StockStatus } from "@prisma/client";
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
  postInventoryMovement,
  roundQty,
} from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  hasPermission,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createReturnSchema,
  inspectReturnSchema,
  type CreateReturnInput,
  type InspectReturnInput,
  type ListReturnsQuery,
  type ReturnDispositionValue,
} from "./inventory-control.schema";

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

function assertCanReadReturns(actor: AuthenticatedActor) {
  if (
    !hasPermission(actor, "inventory:read") &&
    !hasPermission(actor, "return:manage")
  ) {
    throw forbiddenError("Anda tidak memiliki izin untuk melihat retur barang.");
  }
}

async function lockReturnRow(tx: Prisma.TransactionClient, id: string) {
  if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "return_orders" WHERE "id" = ${id} FOR UPDATE
    `;
  }
}

const SUPPLIER_RETURN_ALLOWED_DISPOSITIONS = new Set<ReturnDispositionValue>([
  "SUPPLIER_RETURN",
  "DISPOSAL",
]);

function dispositionToStockStatus(
  disposition: ReturnDispositionValue,
): StockStatus | null {
  switch (disposition) {
    case "RESTOCK_AVAILABLE":
      return "AVAILABLE";
    case "QUARANTINE":
      return "QUARANTINE";
    case "DAMAGED":
      return "DAMAGED";
    case "SUPPLIER_RETURN":
    case "DISPOSAL":
      return null; // Not restocked into warehouse on-hand inventory
  }
}

export async function listReturns(
  actor: AuthenticatedActor,
  query: Partial<ListReturnsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadReturns(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      returns: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.ReturnOrderWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.type ? { type: query.type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { reason: { contains: query.search, mode: "insensitive" } },
            { salesOrder: { code: { contains: query.search, mode: "insensitive" } } },
            { customer: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.returnOrder.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        salesOrder: { select: { id: true, code: true } },
        customer: { select: { id: true, code: true, name: true } },
        supplier: { select: { id: true, code: true, name: true } },
        _count: { select: { items: true } },
      },
    }),
    db.returnOrder.count({ where }),
  ]);

  return {
    returns: rows.map((row) => ({
      id: row.id,
      code: row.code,
      type: row.type,
      status: row.status,
      reason: row.reason,
      warehouse: row.warehouse,
      salesOrder: row.salesOrder,
      customer: row.customer,
      supplier: row.supplier,
      itemCount: row._count.items,
      inspectedAt: row.inspectedAt,
      completedAt: row.completedAt,
      createdAt: row.createdAt,
    })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getReturnById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadReturns(actor);

  const row = await db.returnOrder.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      salesOrder: { select: { id: true, code: true } },
      shipment: { select: { id: true, code: true, suratJalanCode: true } },
      customer: { select: { id: true, code: true, name: true } },
      supplier: { select: { id: true, code: true, name: true } },
      receivingLocation: { select: { id: true, code: true, name: true, type: true } },
      createdBy: { select: { id: true, employeeCode: true, fullName: true } },
      inspectedBy: { select: { id: true, employeeCode: true, fullName: true } },
      completedBy: { select: { id: true, employeeCode: true, fullName: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
          targetLocation: { select: { id: true, code: true, name: true, type: true } },
        },
      },
    },
  });

  if (!row) {
    throw notFoundError("Retur barang tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, row.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang retur ini.");
  }

  return {
    id: row.id,
    code: row.code,
    type: row.type,
    status: row.status,
    reason: row.reason,
    notes: row.notes,
    warehouse: row.warehouse,
    salesOrder: row.salesOrder,
    shipment: row.shipment,
    customer: row.customer,
    supplier: row.supplier,
    receivingLocation: row.receivingLocation,
    createdBy: row.createdBy,
    inspectedBy: row.inspectedBy,
    inspectedAt: row.inspectedAt,
    completedBy: row.completedBy,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    items: row.items.map((it) => ({
      id: it.id,
      product: it.product,
      returnedBaseQty: decimalToNumber(it.returnedBaseQty),
      disposition: it.disposition,
      targetLocation: it.targetLocation,
      inspectionNote: it.inspectionNote,
    })),
  };
}

/**
 * Registers a Return Order (status REGISTERED).
 * Does NOT post stock until inspection & disposition are completed.
 */
export async function createReturn(
  actor: AuthenticatedActor,
  rawInput: CreateReturnInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createReturnSchema.parse(rawInput);
  assertAuthorized(actor, {
    permission: "return:manage",
    warehouseId: input.warehouseId,
  });

  const [warehouse, receivingLocation] = await Promise.all([
    db.warehouse.findUnique({
      where: { id: input.warehouseId },
      select: { id: true, code: true, timezone: true, isActive: true },
    }),
    db.location.findUnique({
      where: { id: input.receivingLocationId },
      select: { id: true, warehouseId: true, isActive: true },
    }),
  ]);

  if (!warehouse || !warehouse.isActive) {
    throw validationError("Gudang tidak ditemukan atau tidak aktif.");
  }
  if (
    !receivingLocation ||
    receivingLocation.warehouseId !== warehouse.id ||
    !receivingLocation.isActive
  ) {
    throw validationError("Lokasi penerimaan retur tidak valid pada gudang ini.");
  }

  let linkedSalesOrderItems: Array<{
    productId: string;
    dispatchedBaseQty: Prisma.Decimal | number | string;
  }> | null = null;
  let linkedShipmentItems: Array<{
    productId: string;
    dispatchedBaseQty: Prisma.Decimal | number | string;
  }> | null = null;

  if (input.salesOrderId) {
    const so = await db.salesOrder.findUnique({
      where: { id: input.salesOrderId },
      select: {
        id: true,
        code: true,
        warehouseId: true,
        status: true,
        items: {
          select: { productId: true, dispatchedBaseQty: true },
        },
      },
    });
    if (!so || so.warehouseId !== warehouse.id) {
      throw validationError(
        "Sales Order referensi tidak ditemukan pada gudang ini.",
      );
    }
    if (
      so.status !== "PARTIALLY_FULFILLED" &&
      so.status !== "FULFILLED"
    ) {
      throw validationError(
        `Sales Order ${so.code} belum memiliki pengiriman (dispatch) sehingga tidak dapat diretur.`,
      );
    }
    linkedSalesOrderItems = so.items;
  }
  if (input.shipmentId) {
    const shp = await db.shipment.findUnique({
      where: { id: input.shipmentId },
      select: {
        id: true,
        code: true,
        warehouseId: true,
        status: true,
        deliveryOrder: {
          select: {
            items: { select: { productId: true, dispatchedBaseQty: true } },
          },
        },
      },
    });
    if (!shp || shp.warehouseId !== warehouse.id) {
      throw validationError(
        "Pengiriman referensi tidak ditemukan pada gudang ini.",
      );
    }
    if (
      shp.status !== "DISPATCHED" &&
      shp.status !== "DELIVERED" &&
      shp.status !== "PARTIALLY_DELIVERED"
    ) {
      throw validationError(
        `Pengiriman ${shp.code} belum diposting dispatch sehingga tidak dapat diretur.`,
      );
    }
    linkedShipmentItems = shp.deliveryOrder.items;
  }
  if (input.customerId) {
    const cust = await db.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true },
    });
    if (!cust) {
      throw validationError("Pelanggan referensi tidak ditemukan.");
    }
  }
  if (input.supplierId) {
    const sup = await db.supplier.findUnique({
      where: { id: input.supplierId },
      select: { id: true },
    });
    if (!sup) {
      throw validationError("Pemasok referensi tidak ditemukan.");
    }
  }

  const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, sku: true, baseUom: true },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  // Aggregate requested return quantities per product
  const requestedByProduct = new Map<string, number>();
  const resolvedItems = input.items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw validationError("Produk pada baris retur tidak ditemukan.");
    }
    const returnedBaseQty = roundQty(item.returnedBaseQty);
    assertValidQtyForUom(returnedBaseQty, product.baseUom, "Jumlah retur");
    requestedByProduct.set(
      item.productId,
      roundQty((requestedByProduct.get(item.productId) ?? 0) + returnedBaseQty),
    );
    return {
      productId: item.productId,
      returnedBaseQty,
    };
  });

  // Up-front business validation: prevent returning items that were never dispatched / never in stock
  if (input.type === "CUSTOMER_RETURN") {
    if (linkedShipmentItems) {
      const dispatchedMap = new Map<string, number>();
      for (const it of linkedShipmentItems) {
        dispatchedMap.set(
          it.productId,
          roundQty(
            (dispatchedMap.get(it.productId) ?? 0) +
              decimalToNumber(it.dispatchedBaseQty),
          ),
        );
      }
      const existingRetItems = await db.returnOrderItem.findMany({
        where: {
          returnOrder: {
            shipmentId: input.shipmentId!,
            status: { not: "CANCELLED" },
          },
          productId: { in: productIds },
        },
        select: { productId: true, returnedBaseQty: true },
      });
      const alreadyReturnedMap = new Map<string, number>();
      for (const r of existingRetItems) {
        alreadyReturnedMap.set(
          r.productId,
          roundQty(
            (alreadyReturnedMap.get(r.productId) ?? 0) +
              decimalToNumber(r.returnedBaseQty),
          ),
        );
      }
      for (const [prodId, reqQty] of requestedByProduct.entries()) {
        const sku = productMap.get(prodId)?.sku ?? prodId;
        const dispatched = dispatchedMap.get(prodId) ?? 0;
        const alreadyRet = alreadyReturnedMap.get(prodId) ?? 0;
        const maxReturnable = roundQty(Math.max(0, dispatched - alreadyRet));
        if (dispatched <= 0) {
          throw validationError(
            `Produk ${sku} tidak pernah dikirim pada pengiriman referensi ini.`,
          );
        }
        if (reqQty > maxReturnable) {
          throw validationError(
            `Jumlah retur ${sku} (${reqQty}) melebihi sisa jumlah terkirim yang dapat diretur (${maxReturnable}).`,
          );
        }
      }
    } else if (linkedSalesOrderItems) {
      const dispatchedMap = new Map<string, number>();
      for (const it of linkedSalesOrderItems) {
        dispatchedMap.set(
          it.productId,
          roundQty(
            (dispatchedMap.get(it.productId) ?? 0) +
              decimalToNumber(it.dispatchedBaseQty),
          ),
        );
      }
      const existingRetItems = await db.returnOrderItem.findMany({
        where: {
          returnOrder: {
            salesOrderId: input.salesOrderId!,
            status: { not: "CANCELLED" },
          },
          productId: { in: productIds },
        },
        select: { productId: true, returnedBaseQty: true },
      });
      const alreadyReturnedMap = new Map<string, number>();
      for (const r of existingRetItems) {
        alreadyReturnedMap.set(
          r.productId,
          roundQty(
            (alreadyReturnedMap.get(r.productId) ?? 0) +
              decimalToNumber(r.returnedBaseQty),
          ),
        );
      }
      for (const [prodId, reqQty] of requestedByProduct.entries()) {
        const sku = productMap.get(prodId)?.sku ?? prodId;
        const dispatched = dispatchedMap.get(prodId) ?? 0;
        const alreadyRet = alreadyReturnedMap.get(prodId) ?? 0;
        const maxReturnable = roundQty(Math.max(0, dispatched - alreadyRet));
        if (dispatched <= 0) {
          throw validationError(
            `Produk ${sku} belum pernah dikirim pada Sales Order referensi ini.`,
          );
        }
        if (reqQty > maxReturnable) {
          throw validationError(
            `Jumlah retur ${sku} (${reqQty}) melebihi sisa jumlah terkirim pada Sales Order (${maxReturnable}).`,
          );
        }
      }
    } else {
      // Unlinked customer return: aggregate dispatched & returned quantities in DB (avoid unbounded findMany)
      const totalDispatchedMap = new Map<string, number>();
      if (typeof db.inventoryMovement.groupBy === "function") {
        const grouped = await db.inventoryMovement.groupBy({
          by: ["productId"],
          where: {
            warehouseId: warehouse.id,
            productId: { in: productIds },
            movementType: "OUTBOUND_DISPATCH",
          },
          _sum: { qtyDelta: true },
        });
        for (const g of grouped) {
          totalDispatchedMap.set(
            g.productId,
            roundQty(Math.abs(decimalToNumber(g._sum.qtyDelta))),
          );
        }
      } else {
        const dispatchMovements = await db.inventoryMovement.findMany({
          where: {
            warehouseId: warehouse.id,
            productId: { in: productIds },
            movementType: "OUTBOUND_DISPATCH",
          },
          select: { productId: true, qtyDelta: true },
        });
        for (const m of dispatchMovements) {
          totalDispatchedMap.set(
            m.productId,
            roundQty(
              (totalDispatchedMap.get(m.productId) ?? 0) +
                Math.abs(decimalToNumber(m.qtyDelta)),
            ),
          );
        }
      }

      const totalReturnedMap = new Map<string, number>();
      if (typeof db.returnOrderItem.groupBy === "function") {
        const groupedRet = await db.returnOrderItem.groupBy({
          by: ["productId"],
          where: {
            returnOrder: {
              warehouseId: warehouse.id,
              type: "CUSTOMER_RETURN",
              status: { not: "CANCELLED" },
            },
            productId: { in: productIds },
          },
          _sum: { returnedBaseQty: true },
        });
        for (const g of groupedRet) {
          totalReturnedMap.set(
            g.productId,
            roundQty(decimalToNumber(g._sum.returnedBaseQty)),
          );
        }
      } else {
        const existingRetItems = await db.returnOrderItem.findMany({
          where: {
            returnOrder: {
              warehouseId: warehouse.id,
              type: "CUSTOMER_RETURN",
              status: { not: "CANCELLED" },
            },
            productId: { in: productIds },
          },
          select: { productId: true, returnedBaseQty: true },
        });
        for (const r of existingRetItems) {
          totalReturnedMap.set(
            r.productId,
            roundQty(
              (totalReturnedMap.get(r.productId) ?? 0) +
                decimalToNumber(r.returnedBaseQty),
            ),
          );
        }
      }
      for (const [prodId, reqQty] of requestedByProduct.entries()) {
        const sku = productMap.get(prodId)?.sku ?? prodId;
        const totalDispatched = totalDispatchedMap.get(prodId) ?? 0;
        const totalReturned = totalReturnedMap.get(prodId) ?? 0;
        const maxReturnable = roundQty(
          Math.max(0, totalDispatched - totalReturned),
        );
        if (totalDispatched <= 0) {
          throw validationError(
            `Produk ${sku} belum pernah dikirim (dispatch) ke pelanggan dari gudang ini sehingga tidak dapat diretur.`,
          );
        }
        if (reqQty > maxReturnable) {
          throw validationError(
            `Jumlah retur ${sku} (${reqQty}) melebihi total jumlah yang pernah dikirim dan belum diretur (${maxReturnable}).`,
          );
        }
      }
    }
  } else {
    // SUPPLIER_RETURN: verify product exists in warehouse on-hand stock
    const whBalances = await db.inventoryBalance.findMany({
      where: {
        warehouseId: warehouse.id,
        productId: { in: productIds },
        qtyOnHand: { gt: 0 },
      },
      select: { productId: true, qtyOnHand: true, qtyReserved: true },
    });
    const onHandMap = new Map<string, number>();
    for (const b of whBalances) {
      const free = roundQty(
        Math.max(0, decimalToNumber(b.qtyOnHand) - decimalToNumber(b.qtyReserved)),
      );
      onHandMap.set(
        b.productId,
        roundQty((onHandMap.get(b.productId) ?? 0) + free),
      );
    }
    for (const [prodId, reqQty] of requestedByProduct.entries()) {
      const sku = productMap.get(prodId)?.sku ?? prodId;
      const available = onHandMap.get(prodId) ?? 0;
      if (available < reqQty) {
        throw validationError(
          `Stok ${sku} di gudang tidak mencukupi untuk retur ke pemasok (diminta: ${reqQty}, tersedia: ${available}).`,
        );
      }
    }
  }

  return db.$transaction(async (tx) => {
    // Serialize concurrent return creations against the same shipment / sales order / warehouse
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      if (input.shipmentId) {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "shipments" WHERE "id" = ${input.shipmentId} FOR UPDATE
        `;
      } else if (input.salesOrderId) {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "sales_orders" WHERE "id" = ${input.salesOrderId} FOR UPDATE
        `;
      } else {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "warehouses" WHERE "id" = ${warehouse.id} FOR UPDATE
        `;
      }
    }

    // Re-verify returnable quantities / on-hand stock inside the lock to eliminate TOCTOU races
    const reader = tx as unknown as PrismaClient;
    if (input.type === "CUSTOMER_RETURN") {
      if (linkedShipmentItems && reader.returnOrderItem?.findMany) {
        const dispatchedMap = new Map<string, number>();
        for (const it of linkedShipmentItems) {
          dispatchedMap.set(
            it.productId,
            roundQty(
              (dispatchedMap.get(it.productId) ?? 0) +
                decimalToNumber(it.dispatchedBaseQty),
            ),
          );
        }
        const freshRetItems = await reader.returnOrderItem.findMany({
          where: {
            returnOrder: {
              shipmentId: input.shipmentId!,
              status: { not: "CANCELLED" },
            },
            productId: { in: productIds },
          },
          select: { productId: true, returnedBaseQty: true },
        });
        const alreadyMap = new Map<string, number>();
        for (const r of freshRetItems) {
          alreadyMap.set(
            r.productId,
            roundQty(
              (alreadyMap.get(r.productId) ?? 0) +
                decimalToNumber(r.returnedBaseQty),
            ),
          );
        }
        for (const [prodId, reqQty] of requestedByProduct.entries()) {
          const sku = productMap.get(prodId)?.sku ?? prodId;
          const maxRet = roundQty(
            Math.max(
              0,
              (dispatchedMap.get(prodId) ?? 0) - (alreadyMap.get(prodId) ?? 0),
            ),
          );
          if (reqQty > maxRet) {
            throw validationError(
              `Jumlah retur ${sku} (${reqQty}) melebihi sisa jumlah terkirim yang dapat diretur (${maxRet}).`,
            );
          }
        }
      } else if (linkedSalesOrderItems && reader.returnOrderItem?.findMany) {
        const dispatchedMap = new Map<string, number>();
        for (const it of linkedSalesOrderItems) {
          dispatchedMap.set(
            it.productId,
            roundQty(
              (dispatchedMap.get(it.productId) ?? 0) +
                decimalToNumber(it.dispatchedBaseQty),
            ),
          );
        }
        const freshRetItems = await reader.returnOrderItem.findMany({
          where: {
            returnOrder: {
              salesOrderId: input.salesOrderId!,
              status: { not: "CANCELLED" },
            },
            productId: { in: productIds },
          },
          select: { productId: true, returnedBaseQty: true },
        });
        const alreadyMap = new Map<string, number>();
        for (const r of freshRetItems) {
          alreadyMap.set(
            r.productId,
            roundQty(
              (alreadyMap.get(r.productId) ?? 0) +
                decimalToNumber(r.returnedBaseQty),
            ),
          );
        }
        for (const [prodId, reqQty] of requestedByProduct.entries()) {
          const sku = productMap.get(prodId)?.sku ?? prodId;
          const maxRet = roundQty(
            Math.max(
              0,
              (dispatchedMap.get(prodId) ?? 0) - (alreadyMap.get(prodId) ?? 0),
            ),
          );
          if (reqQty > maxRet) {
            throw validationError(
              `Jumlah retur ${sku} (${reqQty}) melebihi sisa jumlah terkirim pada Sales Order (${maxRet}).`,
            );
          }
        }
      } else if (
        !linkedShipmentItems &&
        !linkedSalesOrderItems &&
        reader.inventoryMovement &&
        reader.returnOrderItem
      ) {
        // Re-verify unlinked customer return cap inside the warehouse FOR UPDATE lock
        const totalDispatchedMap = new Map<string, number>();
        if (typeof reader.inventoryMovement.groupBy === "function") {
          const grouped = await reader.inventoryMovement.groupBy({
            by: ["productId"],
            where: {
              warehouseId: warehouse.id,
              productId: { in: productIds },
              movementType: "OUTBOUND_DISPATCH",
            },
            _sum: { qtyDelta: true },
          });
          for (const g of grouped) {
            totalDispatchedMap.set(
              g.productId,
              roundQty(Math.abs(decimalToNumber(g._sum.qtyDelta))),
            );
          }
        } else if (typeof reader.inventoryMovement.findMany === "function") {
          const dispatchMovements = await reader.inventoryMovement.findMany({
            where: {
              warehouseId: warehouse.id,
              productId: { in: productIds },
              movementType: "OUTBOUND_DISPATCH",
            },
            select: { productId: true, qtyDelta: true },
          });
          for (const m of dispatchMovements) {
            totalDispatchedMap.set(
              m.productId,
              roundQty(
                (totalDispatchedMap.get(m.productId) ?? 0) +
                  Math.abs(decimalToNumber(m.qtyDelta)),
              ),
            );
          }
        }

        const totalReturnedMap = new Map<string, number>();
        if (typeof reader.returnOrderItem.groupBy === "function") {
          const groupedRet = await reader.returnOrderItem.groupBy({
            by: ["productId"],
            where: {
              returnOrder: {
                warehouseId: warehouse.id,
                type: "CUSTOMER_RETURN",
                status: { not: "CANCELLED" },
              },
              productId: { in: productIds },
            },
            _sum: { returnedBaseQty: true },
          });
          for (const g of groupedRet) {
            totalReturnedMap.set(
              g.productId,
              roundQty(decimalToNumber(g._sum.returnedBaseQty)),
            );
          }
        } else if (typeof reader.returnOrderItem.findMany === "function") {
          const freshRetItems = await reader.returnOrderItem.findMany({
            where: {
              returnOrder: {
                warehouseId: warehouse.id,
                type: "CUSTOMER_RETURN",
                status: { not: "CANCELLED" },
              },
              productId: { in: productIds },
            },
            select: { productId: true, returnedBaseQty: true },
          });
          for (const r of freshRetItems) {
            totalReturnedMap.set(
              r.productId,
              roundQty(
                (totalReturnedMap.get(r.productId) ?? 0) +
                  decimalToNumber(r.returnedBaseQty),
              ),
            );
          }
        }

        for (const [prodId, reqQty] of requestedByProduct.entries()) {
          const sku = productMap.get(prodId)?.sku ?? prodId;
          const totalDispatched = totalDispatchedMap.get(prodId) ?? 0;
          const totalReturned = totalReturnedMap.get(prodId) ?? 0;
          const maxReturnable = roundQty(
            Math.max(0, totalDispatched - totalReturned),
          );
          if (totalDispatched <= 0) {
            throw validationError(
              `Produk ${sku} belum pernah dikirim (dispatch) ke pelanggan dari gudang ini sehingga tidak dapat diretur.`,
            );
          }
          if (reqQty > maxReturnable) {
            throw validationError(
              `Jumlah retur ${sku} (${reqQty}) melebihi total jumlah yang pernah dikirim dan belum diretur (${maxReturnable}).`,
            );
          }
        }
      }
    }

    const seq = await nextDocumentCode(
      {
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        prefix: "RET",
        timeZone: warehouse.timezone,
      },
      tx,
    );

    const created = await tx.returnOrder.create({
      data: {
        code: seq.code,
        warehouseId: warehouse.id,
        type: input.type,
        status: "REGISTERED",
        salesOrderId: input.salesOrderId || null,
        shipmentId: input.shipmentId || null,
        customerId: input.customerId || null,
        supplierId: input.supplierId || null,
        receivingLocationId: receivingLocation.id,
        reason: input.reason,
        notes: input.notes || null,
        createdById: actor.userId,
        items: { create: resolvedItems },
      },
      select: { id: true, code: true, status: true, warehouseId: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "RETURN_ORDER_CREATED",
        entityType: "ReturnOrder",
        entityId: created.id,
        warehouseId: warehouse.id,
        after: { code: created.code, type: input.type, itemCount: resolvedItems.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return created;
  });
}

/**
 * Inspects returned items and assigns dispositions before restocking.
 */
export async function inspectReturn(
  actor: AuthenticatedActor,
  id: string,
  rawInput: InspectReturnInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = inspectReturnSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "return:manage" });

  return db.$transaction(async (tx) => {
    await lockReturnRow(tx, id);

    const ret = await tx.returnOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!ret) {
      throw notFoundError("Retur barang tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, ret.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang retur ini.");
    }
    if (ret.status !== "REGISTERED" && ret.status !== "INSPECTED") {
      throw validationError(
        "Inspeksi hanya dapat dilakukan pada retur berstatus REGISTERED atau INSPECTED.",
      );
    }

    const itemMap = new Map(ret.items.map((i) => [i.id, i]));
    const targetLocIds = Array.from(
      new Set(
        input.items
          .map((i) => i.targetLocationId)
          .filter((x): x is string => Boolean(x)),
      ),
    );
    const locations =
      targetLocIds.length > 0
        ? await tx.location.findMany({
            where: {
              id: { in: targetLocIds },
              warehouseId: ret.warehouseId,
              isActive: true,
            },
            select: { id: true },
          })
        : [];
    const validLocSet = new Set(locations.map((l) => l.id));

    for (const entry of input.items) {
      if (!itemMap.has(entry.itemId)) {
        throw validationError("Baris retur tidak ditemukan.");
      }
      if (
        ret.type === "SUPPLIER_RETURN" &&
        !SUPPLIER_RETURN_ALLOWED_DISPOSITIONS.has(entry.disposition)
      ) {
        throw validationError(
          "Retur ke pemasok hanya dapat menggunakan disposisi SUPPLIER_RETURN atau DISPOSAL.",
        );
      }
      const needsLocation =
        ret.type === "CUSTOMER_RETURN" &&
        dispositionToStockStatus(entry.disposition) !== null;
      const locId = entry.targetLocationId ?? ret.receivingLocationId;
      if (
        entry.targetLocationId &&
        !validLocSet.has(entry.targetLocationId)
      ) {
        throw validationError(
          "Lokasi tujuan disposisi tidak valid pada gudang ini.",
        );
      }

      await tx.returnOrderItem.update({
        where: { id: entry.itemId },
        data: {
          disposition: entry.disposition,
          targetLocationId:
            needsLocation ||
            (ret.type === "SUPPLIER_RETURN" && entry.targetLocationId)
              ? locId
              : null,
          inspectionNote: entry.inspectionNote || null,
        },
      });
    }

    const updated = await tx.returnOrder.update({
      where: { id: ret.id },
      data: {
        status: "INSPECTED",
        inspectedById: actor.userId,
        inspectedAt: new Date(),
      },
      select: { id: true, code: true, status: true, inspectedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "RETURN_ORDER_INSPECTED",
        entityType: "ReturnOrder",
        entityId: updated.id,
        warehouseId: ret.warehouseId,
        after: { inspectedItemCount: input.items.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return updated;
  });
}

/**
 * Completes an INSPECTED Return Order and posts RETURN_RECEIPT ledger movements
 * for items classified as RESTOCK_AVAILABLE, QUARANTINE, or DAMAGED.
 */
export async function completeReturn(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "return:manage" });

  return db.$transaction(async (tx) => {
    await lockReturnRow(tx, id);

    const ret = await tx.returnOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!ret) {
      throw notFoundError("Retur barang tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, ret.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang retur ini.");
    }
    if (ret.status !== "INSPECTED") {
      throw validationError(
        "Retur barang harus melalui tahap inspeksi (INSPECTED) sebelum diselesaikan.",
      );
    }

    const uninspected = ret.items.filter((i) => !i.disposition);
    if (uninspected.length > 0) {
      throw validationError(
        `Masih ada ${uninspected.length} baris retur yang belum ditetapkan disposisinya.`,
      );
    }

    for (const item of ret.items) {
      if (ret.type === "SUPPLIER_RETURN") {
        // Outbound return to supplier: deduct unreserved stock from warehouse balances
        if (!SUPPLIER_RETURN_ALLOWED_DISPOSITIONS.has(item.disposition!)) {
          throw validationError(
            "Retur ke pemasok tidak valid untuk disposisi restock.",
          );
        }

        let remainingToDeduct = roundQty(decimalToNumber(item.returnedBaseQty));
        const candidateBalances = await tx.inventoryBalance.findMany({
          where: {
            warehouseId: ret.warehouseId,
            productId: item.productId,
            ...(item.targetLocationId
              ? { locationId: item.targetLocationId }
              : {}),
            qtyOnHand: { gt: 0 },
          },
          orderBy: [{ id: "asc" }],
          select: {
            id: true,
            locationId: true,
            status: true,
            qtyOnHand: true,
            qtyReserved: true,
          },
        });

        let seqIdx = 0;
        for (const bal of candidateBalances) {
          if (remainingToDeduct <= 0) break;
          const freeQty = roundQty(
            Math.max(
              0,
              decimalToNumber(bal.qtyOnHand) - decimalToNumber(bal.qtyReserved),
            ),
          );
          if (freeQty <= 0) continue;

          const deductQty = roundQty(Math.min(remainingToDeduct, freeQty));
          seqIdx += 1;
          await postInventoryMovement(
            {
              warehouseId: ret.warehouseId,
              locationId: bal.locationId,
              productId: item.productId,
              movementType: "ADJUSTMENT_OUT",
              status: bal.status,
              qtyDelta: -deductQty,
              referenceType: "RETURN_ORDER",
              referenceId: ret.id,
              referenceCode: ret.code,
              idempotencyKey: `ret-out:${ret.id}:${item.id}:${seqIdx}`,
              reason: `Retur ke pemasok ${ret.code} (${item.disposition})`,
              actorId: actor.userId,
            },
            tx,
          );
          remainingToDeduct = roundQty(remainingToDeduct - deductQty);
        }

        if (remainingToDeduct > 0) {
          throw validationError(
            `Stok bebas tidak mencukupi untuk menyelesaikan retur ke pemasok ${ret.code} (kurang ${remainingToDeduct}).`,
          );
        }
        continue;
      }

      // CUSTOMER_RETURN: credit stock for RESTOCK_AVAILABLE, QUARANTINE, or DAMAGED
      const targetStatus = dispositionToStockStatus(item.disposition!);
      if (!targetStatus) continue;

      const targetLocationId = item.targetLocationId ?? ret.receivingLocationId;
      await postInventoryMovement(
        {
          warehouseId: ret.warehouseId,
          locationId: targetLocationId,
          productId: item.productId,
          movementType: "RETURN_RECEIPT",
          status: targetStatus,
          qtyDelta: decimalToNumber(item.returnedBaseQty),
          referenceType: "RETURN_ORDER",
          referenceId: ret.id,
          referenceCode: ret.code,
          idempotencyKey: `ret-post:${ret.id}:${item.id}`,
          reason: `Retur ${ret.code} (${item.disposition})`,
          actorId: actor.userId,
        },
        tx,
      );
    }

    const completed = await tx.returnOrder.update({
      where: { id: ret.id },
      data: {
        status: "COMPLETED",
        completedById: actor.userId,
        completedAt: new Date(),
      },
      select: { id: true, code: true, status: true, completedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "RETURN_ORDER_COMPLETED",
        entityType: "ReturnOrder",
        entityId: completed.id,
        warehouseId: ret.warehouseId,
        before: { status: "INSPECTED" },
        after: { status: "COMPLETED", itemCount: ret.items.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return completed;
  });
}

export async function cancelReturn(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "return:manage" });

  return db.$transaction(async (tx) => {
    await lockReturnRow(tx, id);
    const ret = await tx.returnOrder.findUnique({
      where: { id },
      select: { id: true, code: true, warehouseId: true, status: true },
    });
    if (!ret) {
      throw notFoundError("Retur barang tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, ret.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang retur ini.");
    }
    if (ret.status !== "REGISTERED" && ret.status !== "INSPECTED") {
      throw validationError(
        "Hanya retur yang belum diselesaikan yang dapat dibatalkan.",
      );
    }

    const cancelled = await tx.returnOrder.update({
      where: { id: ret.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
      select: { id: true, code: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "RETURN_ORDER_CANCELLED",
        entityType: "ReturnOrder",
        entityId: cancelled.id,
        warehouseId: ret.warehouseId,
        before: { status: ret.status },
        after: { status: "CANCELLED" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return cancelled;
  });
}
