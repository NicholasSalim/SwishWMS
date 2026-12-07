import type { PrismaClient, SalesOrderStatus } from "@prisma/client";
import { reserveInventory } from "../src/server/modules/inventory/inventory.service";

interface SoSeed {
  code: string;
  warehouseCode: "WH01" | "WH02";
  customerCode: string;
  status: SalesOrderStatus;
  daysFromNow: number;
  customerPoRef: string;
  notes: string;
  items: Array<{
    sku: string;
    uomCode: string;
    orderedQty: number;
    orderedBaseQty: number;
    reserveQty: number;
    dispatchedBaseQty: number;
    unitPrice: number;
  }>;
}

const SAMPLE_SOS: readonly SoSeed[] = [
  {
    code: "SO-WH01-202612-9001",
    warehouseCode: "WH01",
    customerCode: "CUST-001",
    status: "DRAFT",
    daysFromNow: 5,
    customerPoRef: "CPO-2026-881",
    notes: "Pesanan pengemasan rutin bulan Desember",
    items: [
      {
        sku: "PKG-BOX-4030",
        uomCode: "PCS",
        orderedQty: 50,
        orderedBaseQty: 50,
        reserveQty: 0,
        dispatchedBaseQty: 0,
        unitPrice: 9500,
      },
      {
        sku: "PKG-TAPE-48",
        uomCode: "PCS",
        orderedQty: 30,
        orderedBaseQty: 30,
        reserveQty: 0,
        dispatchedBaseQty: 0,
        unitPrice: 14500,
      },
    ],
  },
  {
    code: "SO-WH01-202612-9002",
    warehouseCode: "WH01",
    customerCode: "CUST-002",
    status: "APPROVED",
    daysFromNow: 2,
    customerPoRef: "CPO-2026-882",
    notes: "Pesanan siap dibuatkan Delivery Order dan picking list",
    items: [
      {
        sku: "FST-BLT-M8X40",
        uomCode: "PCS",
        orderedQty: 100,
        orderedBaseQty: 100,
        reserveQty: 100,
        dispatchedBaseQty: 0,
        unitPrice: 1500,
      },
      {
        sku: "FST-NUT-M8",
        uomCode: "PCS",
        orderedQty: 100,
        orderedBaseQty: 100,
        reserveQty: 100,
        dispatchedBaseQty: 0,
        unitPrice: 850,
      },
    ],
  },
  {
    code: "SO-WH01-202612-9003",
    warehouseCode: "WH01",
    customerCode: "CUST-003",
    status: "APPROVED",
    daysFromNow: 3,
    customerPoRef: "CPO-2026-883",
    notes: "Pengiriman APD untuk proyek konstruksi Bekasi",
    items: [
      {
        sku: "PPE-HLM-WHT",
        uomCode: "PCS",
        orderedQty: 10,
        orderedBaseQty: 10,
        reserveQty: 10,
        dispatchedBaseQty: 0,
        unitPrice: 65000,
      },
      {
        sku: "PPE-GLV-NIT",
        uomCode: "PCS",
        orderedQty: 40,
        orderedBaseQty: 40,
        reserveQty: 40,
        dispatchedBaseQty: 0,
        unitPrice: 18500,
      },
    ],
  },
  {
    code: "SO-WH01-202612-9004",
    warehouseCode: "WH01",
    customerCode: "CUST-004",
    status: "PARTIALLY_FULFILLED",
    daysFromNow: 1,
    customerPoRef: "CPO-2026-884",
    notes: "Pengiriman tahap pertama selesai, sisa menunggu armada kedua",
    items: [
      {
        sku: "ELC-LED-100W",
        uomCode: "PCS",
        orderedQty: 10,
        orderedBaseQty: 10,
        reserveQty: 4,
        dispatchedBaseQty: 6,
        unitPrice: 435000,
      },
      {
        sku: "ELC-MCB-16A",
        uomCode: "PCS",
        orderedQty: 20,
        orderedBaseQty: 20,
        reserveQty: 0,
        dispatchedBaseQty: 20,
        unitPrice: 78000,
      },
    ],
  },
  {
    code: "SO-WH01-202612-9005",
    warehouseCode: "WH01",
    customerCode: "CUST-005",
    status: "FULFILLED",
    daysFromNow: -2,
    customerPoRef: "CPO-2026-885",
    notes: "Pesanan telah terkirim dan diterima penuh oleh pelanggan",
    items: [
      {
        sku: "PKG-TAPE-48",
        uomCode: "PCS",
        orderedQty: 40,
        orderedBaseQty: 40,
        reserveQty: 0,
        dispatchedBaseQty: 40,
        unitPrice: 14500,
      },
    ],
  },
  {
    code: "SO-WH01-202612-9006",
    warehouseCode: "WH01",
    customerCode: "CUST-004",
    status: "CANCELLED",
    daysFromNow: 4,
    customerPoRef: "CPO-2026-886",
    notes: "Dibatalkan oleh pelanggan sebelum proses picking",
    items: [
      {
        sku: "ELC-LED-100W",
        uomCode: "PCS",
        orderedQty: 5,
        orderedBaseQty: 5,
        reserveQty: 0,
        dispatchedBaseQty: 0,
        unitPrice: 435000,
      },
    ],
  },
  {
    code: "SO-WH02-202612-9001",
    warehouseCode: "WH02",
    customerCode: "CUST-002",
    status: "DRAFT",
    daysFromNow: 6,
    customerPoRef: "CPO-SBY-101",
    notes: "Permintaan pengiriman cabang Surabaya",
    items: [
      {
        sku: "PKG-BOX-4030",
        uomCode: "PCS",
        orderedQty: 30,
        orderedBaseQty: 30,
        reserveQty: 0,
        dispatchedBaseQty: 0,
        unitPrice: 9500,
      },
    ],
  },
  {
    code: "SO-WH02-202612-9002",
    warehouseCode: "WH02",
    customerCode: "CUST-003",
    status: "APPROVED",
    daysFromNow: 2,
    customerPoRef: "CPO-SBY-102",
    notes: "Pesanan disetujui di gudang Surabaya",
    items: [
      {
        sku: "FST-BLT-M8X40",
        uomCode: "PCS",
        orderedQty: 50,
        orderedBaseQty: 50,
        reserveQty: 50,
        dispatchedBaseQty: 0,
        unitPrice: 1500,
      },
    ],
  },
];

export async function seedOutbound(prisma: PrismaClient) {
  const warehouses = await prisma.warehouse.findMany({
    where: { code: { in: ["WH01", "WH02"] } },
    select: { id: true, code: true },
  });
  const whByCode = new Map(warehouses.map((w) => [w.code, w.id]));

  const customers = await prisma.customer.findMany({
    select: { id: true, code: true },
  });
  const custByCode = new Map(customers.map((c) => [c.code, c.id]));

  const products = await prisma.product.findMany({
    select: { id: true, sku: true },
  });
  const prodBySku = new Map(products.map((p) => [p.sku, p.id]));

  const users = await prisma.user.findMany({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
    take: 2,
  });
  const creatorId = users[0]?.id;
  const approverId = users[1]?.id ?? creatorId;
  if (!creatorId) {
    console.log("Skipping outbound seed: no active users found.");
    return;
  }

  let createdCount = 0;

  for (const seed of SAMPLE_SOS) {
    const warehouseId = whByCode.get(seed.warehouseCode);
    const customerId = custByCode.get(seed.customerCode);
    if (!warehouseId || !customerId) continue;

    const existing = await prisma.salesOrder.findUnique({
      where: { code: seed.code },
      select: { id: true },
    });
    if (existing) continue;

    const validItems = seed.items
      .map((item) => {
        const productId = prodBySku.get(item.sku);
        if (!productId) return null;
        return { ...item, productId };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (validItems.length === 0) continue;

    const expectedDate = new Date(
      Date.now() + seed.daysFromNow * 24 * 60 * 60 * 1000,
    );

    const isApprovedOrBeyond =
      seed.status === "APPROVED" ||
      seed.status === "PARTIALLY_FULFILLED" ||
      seed.status === "FULFILLED";

    await prisma.$transaction(async (tx) => {
      const createdSo = await tx.salesOrder.create({
        data: {
          code: seed.code,
          warehouseId,
          customerId,
          status: seed.status,
          expectedDate,
          customerPoRef: seed.customerPoRef,
          notes: seed.notes,
          createdById: creatorId,
          approvedById: isApprovedOrBeyond ? approverId : null,
          approvedAt: isApprovedOrBeyond ? new Date() : null,
          cancelledAt: seed.status === "CANCELLED" ? new Date() : null,
          items: {
            create: validItems.map((it) => ({
              productId: it.productId,
              uomCode: it.uomCode,
              orderedQty: it.orderedQty,
              orderedBaseQty: it.orderedBaseQty,
              reservedBaseQty: 0,
              dispatchedBaseQty: it.dispatchedBaseQty,
              unitPrice: it.unitPrice,
            })),
          },
        },
        include: { items: true },
      });

      if (seed.status === "APPROVED" || seed.status === "PARTIALLY_FULFILLED") {
        for (const soItem of createdSo.items) {
          const spec = validItems.find((v) => v.productId === soItem.productId);
          if (!spec || spec.reserveQty <= 0) continue;

          const balances = await tx.inventoryBalance.findMany({
            where: {
              warehouseId,
              productId: soItem.productId,
              status: "AVAILABLE",
              qtyOnHand: { gt: 0 },
              location: { isActive: true, type: "STORAGE" },
            },
            orderBy: [{ updatedAt: "asc" }, { location: { code: "asc" } }],
            select: { locationId: true, qtyOnHand: true, qtyReserved: true },
          });

          let remaining = spec.reserveQty;
          let reservedTotal = 0;

          for (const bal of balances) {
            if (remaining <= 0) break;
            const avail = Math.max(
              0,
              Number(bal.qtyOnHand) - Number(bal.qtyReserved),
            );
            if (avail <= 0) continue;
            const take = Math.min(remaining, avail);
            if (take <= 0) continue;

            await reserveInventory(
              {
                warehouseId,
                locationId: bal.locationId,
                productId: soItem.productId,
                referenceType: "SALES_ORDER_ITEM",
                referenceId: soItem.id,
                qty: take,
                idempotencyKey: `seed-so-res:${seed.code}:${soItem.id}:${bal.locationId}`,
                actorId: approverId,
              },
              tx,
            );
            remaining -= take;
            reservedTotal += take;
          }

          if (reservedTotal > 0) {
            await tx.salesOrderItem.update({
              where: { id: soItem.id },
              data: { reservedBaseQty: reservedTotal },
            });
          }
        }
      }
    });

    createdCount += 1;
  }

  console.log(`Seeded ${createdCount} new outbound Sales Orders.`);
}
