import type { PrismaClient } from "@prisma/client";

export async function seedInventoryControl(prisma: PrismaClient) {
  const wh01 = await prisma.warehouse.findUnique({
    where: { code: "WH01" },
    select: { id: true },
  });
  if (!wh01) return;

  const users = await prisma.user.findMany({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
    take: 2,
  });
  const userA = users[0]?.id;
  if (!userA) return;

  const balances = await prisma.inventoryBalance.findMany({
    where: { warehouseId: wh01.id, status: "AVAILABLE", qtyOnHand: { gt: 0 } },
    orderBy: { updatedAt: "asc" },
    take: 3,
    select: { locationId: true, productId: true, qtyOnHand: true },
  });
  if (balances.length === 0) return;

  const receivingLoc = await prisma.location.findFirst({
    where: { warehouseId: wh01.id, isActive: true, type: "RECEIVING" },
    select: { id: true },
  });
  const storageLocs = await prisma.location.findMany({
    where: { warehouseId: wh01.id, isActive: true, type: "STORAGE" },
    orderBy: { code: "asc" },
    take: 2,
    select: { id: true },
  });

  // 1. Sample Cycle Count (IN_PROGRESS, blind)
  const existingCount = await prisma.stockCount.findUnique({
    where: { code: "OPN-WH01-202612-9001" },
    select: { id: true },
  });
  if (!existingCount) {
    await prisma.stockCount.create({
      data: {
        code: "OPN-WH01-202612-9001",
        warehouseId: wh01.id,
        type: "CYCLE_COUNT",
        isBlind: true,
        status: "IN_PROGRESS",
        notes: "Cycle count rutin rak penyimpanan utama",
        createdById: userA,
        items: {
          create: balances.map((b) => ({
            locationId: b.locationId,
            productId: b.productId,
            stockStatus: "AVAILABLE",
            expectedQty: b.qtyOnHand,
          })),
        },
      },
    });
  }

  // 2. Sample Pending Adjustment Request
  const firstBal = balances[0]!;
  const existingAdj = await prisma.inventoryAdjustment.findUnique({
    where: { code: "ADJ-WH01-202612-9001" },
    select: { id: true },
  });
  if (!existingAdj) {
    const expected = Number(firstBal.qtyOnHand);
    const actual = Math.max(0, expected - 1);
    await prisma.inventoryAdjustment.create({
      data: {
        code: "ADJ-WH01-202612-9001",
        warehouseId: wh01.id,
        status: "PENDING_APPROVAL",
        reason: "Selisih 1 unit kemasan rusak saat inspeksi rak",
        requestedById: userA,
        items: {
          create: [
            {
              locationId: firstBal.locationId,
              productId: firstBal.productId,
              stockStatus: "AVAILABLE",
              expectedQty: expected,
              actualQty: actual,
              qtyDelta: actual - expected,
              note: "Menunggu persetujuan Warehouse Manager",
            },
          ],
        },
      },
    });
  }

  // 3. Sample Draft Internal Transfer
  if (storageLocs.length >= 2) {
    const existingTrf = await prisma.internalTransfer.findUnique({
      where: { code: "TRF-WH01-202612-9001" },
      select: { id: true },
    });
    if (!existingTrf) {
      await prisma.internalTransfer.create({
        data: {
          code: "TRF-WH01-202612-9001",
          scope: "INTERNAL_BIN",
          fromWarehouseId: wh01.id,
          toWarehouseId: wh01.id,
          status: "DRAFT",
          notes: "Relokasi konsolidasi bin penyimpanan",
          createdById: userA,
          items: {
            create: [
              {
                productId: firstBal.productId,
                fromLocationId: firstBal.locationId,
                toLocationId:
                  storageLocs[0]!.id === firstBal.locationId
                    ? storageLocs[1]!.id
                    : storageLocs[0]!.id,
                fromStatus: "AVAILABLE",
                toStatus: "AVAILABLE",
                qtyBase: 2,
              },
            ],
          },
        },
      });
    }
  }

  // 4. Sample Registered Return Order awaiting inspection
  if (receivingLoc) {
    const existingRet = await prisma.returnOrder.findUnique({
      where: { code: "RET-WH01-202612-9001" },
      select: { id: true },
    });
    if (!existingRet) {
      await prisma.returnOrder.create({
        data: {
          code: "RET-WH01-202612-9001",
          warehouseId: wh01.id,
          type: "CUSTOMER_RETURN",
          status: "REGISTERED",
          receivingLocationId: receivingLoc.id,
          reason: "Kemasan luar penyok saat pengiriman",
          createdById: userA,
          items: {
            create: [
              {
                productId: firstBal.productId,
                returnedBaseQty: 2,
              },
            ],
          },
        },
      });
    }
  }

  console.log("Seeded Phase 5 inventory control demo records.");
}
