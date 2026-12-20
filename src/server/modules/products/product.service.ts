import { randomBytes } from "crypto";
import type { PrismaClient } from "@prisma/client";
import { conflictError, notFoundError, validationError } from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import { buildPaginationMeta, isUniqueConstraintError, normalizePagination } from "@/server/db/utils";
import type { RequestMeta } from "@/server/http/route";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import type {
  CreateBarcodeInput,
  CreateCategoryInput,
  CreateProductInput,
  CreateUomConversionInput,
  GenerateInternalBarcodeInput,
  ListCategoriesQuery,
  ListProductsQuery,
  ToggleActiveInput,
  UpdateCategoryInput,
  UpdateProductInput,
} from "./product.schema";

// ---------- Categories ----------

export async function listCategories(
  actor: AuthenticatedActor,
  query: Partial<ListCategoriesQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:read" });

  const { page, pageSize } = normalizePagination(query);

  const where = {
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" as const } },
            { name: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.productCategory.findMany({
      where,
      orderBy: [{ code: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        isActive: true,
        createdAt: true,
        _count: { select: { products: true } },
      },
    }),
    db.productCategory.count({ where }),
  ]);

  return {
    categories: rows.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      isActive: c.isActive,
      createdAt: c.createdAt.toISOString(),
      productsCount: c._count.products,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getCategoryById(
  actor: AuthenticatedActor,
  categoryId: string,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:read" });
  const c = await db.productCategory.findUnique({
    where: { id: categoryId },
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      isActive: true,
      createdAt: true,
      _count: { select: { products: true } },
    },
  });
  if (!c) {
    throw notFoundError("Kategori produk tidak ditemukan.");
  }
  return {
    id: c.id,
    code: c.code,
    name: c.name,
    description: c.description,
    isActive: c.isActive,
    createdAt: c.createdAt.toISOString(),
    productsCount: c._count.products,
  };
}

export async function createCategory(
  actor: AuthenticatedActor,
  input: CreateCategoryInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const existing = await db.productCategory.findUnique({
    where: { code: input.code },
    select: { id: true },
  });
  if (existing) {
    throw conflictError("Kode kategori tersebut sudah terdaftar.");
  }

  try {
    const created = await db.$transaction(async (tx) => {
      const cat = await tx.productCategory.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description,
          isActive: true,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "CATEGORY_CREATED",
          entityType: "ProductCategory",
          entityId: cat.id,
          after: { code: cat.code, name: cat.name },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return cat;
    });

    return {
      category: {
        id: created.id,
        code: created.code,
        name: created.name,
        description: created.description,
        isActive: created.isActive,
        createdAt: created.createdAt.toISOString(),
      },
      message: "Kategori produk berhasil dibuat.",
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw conflictError("Kode kategori tersebut sudah terdaftar.");
    }
    throw err;
  }
}

export async function updateCategory(
  actor: AuthenticatedActor,
  categoryId: string,
  input: UpdateCategoryInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });
  const existing = await db.productCategory.findUnique({
    where: { id: categoryId },
  });
  if (!existing) {
    throw notFoundError("Kategori produk tidak ditemukan.");
  }

  const nextName = input.name ?? existing.name;
  const nextDescription =
    input.description !== undefined ? input.description : existing.description;

  await db.$transaction(async (tx) => {
    await tx.productCategory.update({
      where: { id: categoryId },
      data: { name: nextName, description: nextDescription },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "CATEGORY_UPDATED",
        entityType: "ProductCategory",
        entityId: categoryId,
        before: { name: existing.name, description: existing.description },
        after: { name: nextName, description: nextDescription },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Kategori produk berhasil diperbarui." };
}

export async function setCategoryActive(
  actor: AuthenticatedActor,
  categoryId: string,
  input: ToggleActiveInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });
  const existing = await db.productCategory.findUnique({
    where: { id: categoryId },
  });
  if (!existing) {
    throw notFoundError("Kategori produk tidak ditemukan.");
  }
  if (existing.isActive === input.isActive) {
    return {
      message: input.isActive
        ? "Kategori sudah aktif."
        : "Kategori sudah nonaktif.",
    };
  }

  await db.$transaction(async (tx) => {
    await tx.productCategory.update({
      where: { id: categoryId },
      data: { isActive: input.isActive },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: input.isActive
          ? "CATEGORY_REACTIVATED"
          : "CATEGORY_DEACTIVATED",
        entityType: "ProductCategory",
        entityId: categoryId,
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
      ? "Kategori berhasil diaktifkan kembali."
      : "Kategori berhasil dinonaktifkan.",
  };
}

// ---------- Products ----------

export async function listProducts(
  actor: AuthenticatedActor,
  query: Partial<ListProductsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:read" });

  const { page, pageSize } = normalizePagination(query);

  const where = {
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { sku: { contains: query.search, mode: "insensitive" as const } },
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
              barcodes: {
                some: {
                  code: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy: [{ sku: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        sku: true,
        name: true,
        description: true,
        categoryId: true,
        baseUom: true,
        minStock: true,
        isActive: true,
        createdAt: true,
        category: { select: { id: true, code: true, name: true } },
        _count: { select: { barcodes: true, uomConversions: true } },
      },
    }),
    db.product.count({ where }),
  ]);

  return {
    products: rows.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      description: p.description,
      categoryId: p.categoryId,
      category: p.category,
      baseUom: p.baseUom,
      minStock: p.minStock,
      isActive: p.isActive,
      createdAt: p.createdAt.toISOString(),
      barcodesCount: p._count.barcodes,
      uomConversionsCount: p._count.uomConversions,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getProductById(
  actor: AuthenticatedActor,
  productId: string,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:read" });

  const p = await db.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      sku: true,
      name: true,
      description: true,
      categoryId: true,
      baseUom: true,
      minStock: true,
      isActive: true,
      createdAt: true,
      category: { select: { id: true, code: true, name: true } },
      uomConversions: {
        orderBy: { uomCode: "asc" },
        select: {
          id: true,
          uomCode: true,
          conversionFactor: true,
          createdAt: true,
        },
      },
      barcodes: {
        orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          code: true,
          barcodeType: true,
          uomCode: true,
          isPrimary: true,
          createdAt: true,
        },
      },
    },
  });

  if (!p) {
    throw notFoundError("Produk tidak ditemukan.");
  }

  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    description: p.description,
    categoryId: p.categoryId,
    category: p.category,
    baseUom: p.baseUom,
    minStock: p.minStock,
    isActive: p.isActive,
    createdAt: p.createdAt.toISOString(),
    uomConversions: p.uomConversions.map((u) => ({
      id: u.id,
      uomCode: u.uomCode,
      conversionFactor: Number(u.conversionFactor),
      createdAt: u.createdAt.toISOString(),
    })),
    barcodes: p.barcodes.map((b) => ({
      id: b.id,
      code: b.code,
      barcodeType: b.barcodeType,
      uomCode: b.uomCode,
      isPrimary: b.isPrimary,
      createdAt: b.createdAt.toISOString(),
    })),
  };
}

export async function createProduct(
  actor: AuthenticatedActor,
  input: CreateProductInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const existing = await db.product.findUnique({
    where: { sku: input.sku },
    select: { id: true },
  });
  if (existing) {
    throw conflictError("SKU tersebut sudah terdaftar.");
  }

  if (input.categoryId) {
    const category = await db.productCategory.findUnique({
      where: { id: input.categoryId },
      select: { id: true, isActive: true },
    });
    if (!category || !category.isActive) {
      throw validationError("Kategori produk tidak valid atau nonaktif.");
    }
  }

  try {
    const created = await db.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sku: input.sku,
          name: input.name,
          description: input.description,
          categoryId: input.categoryId,
          baseUom: input.baseUom,
          minStock: input.minStock,
          isActive: true,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "PRODUCT_CREATED",
          entityType: "Product",
          entityId: product.id,
          after: {
            sku: product.sku,
            name: product.name,
            baseUom: product.baseUom,
            categoryId: product.categoryId,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return product;
    });

    return {
      product: {
        id: created.id,
        sku: created.sku,
        name: created.name,
        baseUom: created.baseUom,
        minStock: created.minStock,
        isActive: created.isActive,
        createdAt: created.createdAt.toISOString(),
      },
      message: "Produk berhasil dibuat.",
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw conflictError("SKU tersebut sudah terdaftar.");
    }
    throw err;
  }
}

export async function updateProduct(
  actor: AuthenticatedActor,
  productId: string,
  input: UpdateProductInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const existing = await db.product.findUnique({ where: { id: productId } });
  if (!existing) {
    throw notFoundError("Produk tidak ditemukan.");
  }

  if (input.categoryId && input.categoryId !== existing.categoryId) {
    const category = await db.productCategory.findUnique({
      where: { id: input.categoryId },
      select: { id: true, isActive: true },
    });
    if (!category || !category.isActive) {
      throw validationError("Kategori produk tidak valid atau nonaktif.");
    }
  }

  const nextName = input.name ?? existing.name;
  const nextDescription =
    input.description !== undefined ? input.description : existing.description;
  const nextCategoryId =
    input.categoryId !== undefined ? input.categoryId : existing.categoryId;
  const nextMinStock = input.minStock ?? existing.minStock;

  await db.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: productId },
      data: {
        name: nextName,
        description: nextDescription,
        categoryId: nextCategoryId,
        minStock: nextMinStock,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PRODUCT_UPDATED",
        entityType: "Product",
        entityId: productId,
        before: {
          name: existing.name,
          categoryId: existing.categoryId,
          minStock: existing.minStock,
        },
        after: {
          name: nextName,
          categoryId: nextCategoryId,
          minStock: nextMinStock,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Data produk berhasil diperbarui." };
}

export async function setProductActive(
  actor: AuthenticatedActor,
  productId: string,
  input: ToggleActiveInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const existing = await db.product.findUnique({ where: { id: productId } });
  if (!existing) {
    throw notFoundError("Produk tidak ditemukan.");
  }
  if (existing.isActive === input.isActive) {
    return {
      message: input.isActive
        ? "Produk sudah aktif."
        : "Produk sudah nonaktif.",
    };
  }

  if (!input.isActive) {
    const [
      activeStock,
      activeReservation,
      openPoItem,
      openSoItem,
      openPutaway,
      openPicking,
      openTransferItem,
      openStockCountItem,
      openReturnItem,
      openAdjustmentItem,
      openDiscrepancy,
      openReceivingItem,
    ] = await Promise.all([
      db.inventoryBalance.findFirst({
        where: {
          productId,
          OR: [{ qtyOnHand: { gt: 0 } }, { qtyReserved: { gt: 0 } }],
        },
        select: { id: true },
      }),
      db.inventoryReservation.findFirst({
        where: { productId, status: "ACTIVE" },
        select: { id: true },
      }),
      db.purchaseOrderItem.findFirst({
        where: {
          productId,
          purchaseOrder: {
            status: { in: ["DRAFT", "APPROVED", "PARTIALLY_RECEIVED"] },
          },
        },
        select: { id: true },
      }),
      db.salesOrderItem.findFirst({
        where: {
          productId,
          salesOrder: {
            status: { in: ["DRAFT", "APPROVED", "PARTIALLY_FULFILLED"] },
          },
        },
        select: { id: true },
      }),
      db.putawayTask.findFirst({
        where: { productId, status: { in: ["PENDING", "IN_PROGRESS"] } },
        select: { id: true },
      }),
      db.pickingTask.findFirst({
        where: { productId, status: { in: ["PENDING", "IN_PROGRESS"] } },
        select: { id: true },
      }),
      db.internalTransferItem.findFirst({
        where: {
          productId,
          transfer: { status: { in: ["DRAFT", "IN_TRANSIT"] } },
        },
        select: { id: true },
      }),
      db.stockCountItem.findFirst({
        where: {
          productId,
          stockCount: {
            status: { in: ["DRAFT", "IN_PROGRESS", "PENDING_REVIEW"] },
          },
        },
        select: { id: true },
      }),
      db.returnOrderItem.findFirst({
        where: {
          productId,
          returnOrder: { status: { in: ["REGISTERED", "INSPECTED"] } },
        },
        select: { id: true },
      }),
      db.inventoryAdjustmentItem.findFirst({
        where: {
          productId,
          adjustment: {
            status: { in: ["DRAFT", "PENDING_APPROVAL", "APPROVED"] },
          },
        },
        select: { id: true },
      }),
      db.discrepancy?.findFirst
        ? db.discrepancy.findFirst({
            where: { productId, status: "OPEN" },
            select: { id: true },
          })
        : Promise.resolve(null),
      db.receivingItem?.findFirst
        ? db.receivingItem.findFirst({
            where: {
              productId,
              receiving: { status: "IN_PROGRESS" },
            },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    if (activeStock) {
      throw validationError(
        "Produk tidak dapat dinonaktifkan karena masih memiliki saldo stok aktif.",
      );
    }
    if (activeReservation) {
      throw validationError(
        "Produk tidak dapat dinonaktifkan karena masih memiliki reservasi stok aktif.",
      );
    }
    if (
      openPoItem ||
      openSoItem ||
      openPutaway ||
      openPicking ||
      openTransferItem ||
      openStockCountItem ||
      openReturnItem ||
      openAdjustmentItem ||
      openDiscrepancy ||
      openReceivingItem
    ) {
      throw validationError(
        "Produk tidak dapat dinonaktifkan karena masih digunakan oleh pesanan atau tugas operasional yang aktif.",
      );
    }
  }

  await db.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: productId },
      data: { isActive: input.isActive },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: input.isActive ? "PRODUCT_REACTIVATED" : "PRODUCT_DEACTIVATED",
        entityType: "Product",
        entityId: productId,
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
      ? "Produk berhasil diaktifkan kembali."
      : "Produk berhasil dinonaktifkan.",
  };
}

// ---------- UoM Conversions ----------

export async function addProductUomConversion(
  actor: AuthenticatedActor,
  productId: string,
  input: CreateUomConversionInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true, baseUom: true, isActive: true },
  });
  if (!product) {
    throw notFoundError("Produk tidak ditemukan.");
  }
  if (input.uomCode === product.baseUom) {
    throw validationError(
      "Kode satuan konversi tidak boleh sama dengan satuan dasar produk.",
    );
  }

  const duplicate = await db.productUomConversion.findUnique({
    where: {
      productId_uomCode: { productId, uomCode: input.uomCode },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw conflictError("Konversi untuk satuan tersebut sudah ada.");
  }

  try {
    const created = await db.$transaction(async (tx) => {
      const conv = await tx.productUomConversion.create({
        data: {
          productId,
          uomCode: input.uomCode,
          conversionFactor: input.conversionFactor,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "PRODUCT_UOM_ADDED",
          entityType: "Product",
          entityId: productId,
          after: {
            uomCode: conv.uomCode,
            conversionFactor: Number(conv.conversionFactor),
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return conv;
    });

    return {
      conversion: {
        id: created.id,
        uomCode: created.uomCode,
        conversionFactor: Number(created.conversionFactor),
        createdAt: created.createdAt.toISOString(),
      },
      message: "Konversi satuan berhasil ditambahkan.",
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw conflictError("Konversi untuk satuan tersebut sudah ada.");
    }
    throw err;
  }
}

export async function deleteProductUomConversion(
  actor: AuthenticatedActor,
  productId: string,
  conversionId: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const existing = await db.productUomConversion.findFirst({
    where: { id: conversionId, productId },
  });
  if (!existing) {
    throw notFoundError("Konversi satuan tidak ditemukan.");
  }

  const linkedBarcodeCount = await db.productBarcode.count({
    where: { productId, uomCode: existing.uomCode },
  });
  if (linkedBarcodeCount > 0) {
    throw validationError(
      "Satuan ini masih digunakan oleh barcode terdaftar. Hapus atau ubah barcode terkait terlebih dahulu.",
    );
  }

  const [openPoItem, openSoItem] = await Promise.all([
    db.purchaseOrderItem
      ? db.purchaseOrderItem.findFirst({
          where: {
            productId,
            uomCode: existing.uomCode,
            purchaseOrder: {
              status: { in: ["DRAFT", "APPROVED", "PARTIALLY_RECEIVED"] },
            },
          },
          select: { id: true },
        })
      : Promise.resolve(null),
    db.salesOrderItem
      ? db.salesOrderItem.findFirst({
          where: {
            productId,
            uomCode: existing.uomCode,
            salesOrder: {
              status: { in: ["DRAFT", "APPROVED", "PARTIALLY_FULFILLED"] },
            },
          },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);
  if (openPoItem || openSoItem) {
    throw validationError(
      "Satuan ini masih digunakan pada Purchase Order atau Sales Order yang aktif.",
    );
  }

  await db.$transaction(async (tx) => {
    await tx.productUomConversion.delete({ where: { id: conversionId } });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PRODUCT_UOM_REMOVED",
        entityType: "Product",
        entityId: productId,
        before: {
          uomCode: existing.uomCode,
          conversionFactor: Number(existing.conversionFactor),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Konversi satuan berhasil dihapus." };
}

// ---------- Barcodes ----------

export async function addProductBarcode(
  actor: AuthenticatedActor,
  productId: string,
  input: CreateBarcodeInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const product = await db.product.findUnique({
    where: { id: productId },
    include: { uomConversions: { select: { uomCode: true } } },
  });
  if (!product) {
    throw notFoundError("Produk tidak ditemukan.");
  }

  const effectiveUom = input.uomCode ?? product.baseUom;
  const validUoms = new Set([
    product.baseUom,
    ...product.uomConversions.map((c) => c.uomCode),
  ]);
  if (!validUoms.has(effectiveUom)) {
    throw validationError(
      "Satuan barcode harus berupa satuan dasar atau satuan konversi terdaftar.",
    );
  }

  const duplicate = await db.productBarcode.findUnique({
    where: { code: input.code },
    select: { id: true, productId: true },
  });
  if (duplicate) {
    throw conflictError("Kode barcode tersebut sudah terdaftar pada produk lain.");
  }

  try {
    const created = await db.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.productBarcode.updateMany({
          where: { productId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      const barcode = await tx.productBarcode.create({
        data: {
          productId,
          code: input.code,
          barcodeType: input.barcodeType,
          uomCode: effectiveUom,
          isPrimary: input.isPrimary,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "PRODUCT_BARCODE_ADDED",
          entityType: "Product",
          entityId: productId,
          after: {
            code: barcode.code,
            barcodeType: barcode.barcodeType,
            uomCode: barcode.uomCode,
            isPrimary: barcode.isPrimary,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return barcode;
    });

    return {
      barcode: {
        id: created.id,
        code: created.code,
        barcodeType: created.barcodeType,
        uomCode: created.uomCode,
        isPrimary: created.isPrimary,
        createdAt: created.createdAt.toISOString(),
      },
      message: "Barcode berhasil didaftarkan.",
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw conflictError("Kode barcode tersebut sudah terdaftar.");
    }
    throw err;
  }
}

export async function generateInternalProductBarcode(
  actor: AuthenticatedActor,
  productId: string,
  input: GenerateInternalBarcodeInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true, sku: true },
  });
  if (!product) {
    throw notFoundError("Produk tidak ditemukan.");
  }

  const sanitizedSku = product.sku
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 14);
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  const generatedCode = `SW-${sanitizedSku}-${suffix}`;

  return addProductBarcode(
    actor,
    productId,
    {
      code: generatedCode,
      barcodeType: "INTERNAL",
      uomCode: input.uomCode ?? null,
      isPrimary: input.isPrimary,
    },
    meta,
    db,
  );
}

export async function deleteProductBarcode(
  actor: AuthenticatedActor,
  productId: string,
  barcodeId: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "master_data:manage" });

  const existing = await db.productBarcode.findFirst({
    where: { id: barcodeId, productId },
  });
  if (!existing) {
    throw notFoundError("Barcode tidak ditemukan.");
  }

  await db.$transaction(async (tx) => {
    await tx.productBarcode.delete({ where: { id: barcodeId } });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PRODUCT_BARCODE_REMOVED",
        entityType: "Product",
        entityId: productId,
        before: {
          code: existing.code,
          barcodeType: existing.barcodeType,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Barcode berhasil dihapus." };
}
