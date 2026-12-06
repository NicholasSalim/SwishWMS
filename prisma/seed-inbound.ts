import type {
  InboundDeliveryStatus,
  PrismaClient,
  PurchaseOrderStatus,
} from "@prisma/client";

interface PoSeed {
  code: string;
  warehouseCode: "WH01" | "WH02";
  supplierCode: string;
  status: PurchaseOrderStatus;
  daysFromNow: number;
  notes: string;
  items: Array<{
    sku: string;
    uomCode: string;
    orderedQty: number;
    orderedBaseQty: number;
    receivedBaseQty: number;
    unitPrice: number;
  }>;
}

interface DeliverySeed {
  code: string;
  poCode: string;
  supplierDeliveryNote: string;
  carrierName: string;
  vehicleNumber: string;
  status: InboundDeliveryStatus;
  notes: string;
}

const SAMPLE_POS: readonly PoSeed[] = [
  {
    code: "PO-WH01-202612-9001",
    warehouseCode: "WH01",
    supplierCode: "SUP-001",
    status: "DRAFT",
    daysFromNow: 7,
    notes: "Restock kardus dan lakban bulanan",
    items: [
      { sku: "PKG-BOX-4030", uomCode: "BDL", orderedQty: 20, orderedBaseQty: 400, receivedBaseQty: 0, unitPrice: 170000 },
      { sku: "PKG-TAPE-48", uomCode: "PCS", orderedQty: 200, orderedBaseQty: 200, receivedBaseQty: 0, unitPrice: 12500 },
    ],
  },
  {
    code: "PO-WH01-202612-9002",
    warehouseCode: "WH01",
    supplierCode: "SUP-002",
    status: "APPROVED",
    daysFromNow: 3,
    notes: "Pesanan fastener proyek Q4",
    items: [
      { sku: "FST-BLT-M8X40", uomCode: "PCS", orderedQty: 1500, orderedBaseQty: 1500, receivedBaseQty: 0, unitPrice: 1200 },
      { sku: "FST-NUT-M8", uomCode: "PCS", orderedQty: 1500, orderedBaseQty: 1500, receivedBaseQty: 0, unitPrice: 650 },
    ],
  },
  {
    code: "PO-WH01-202612-9003",
    warehouseCode: "WH01",
    supplierCode: "SUP-003",
    status: "PARTIALLY_RECEIVED",
    daysFromNow: 1,
    notes: "Pengiriman bertahap lampu LED dan MCB",
    items: [
      { sku: "ELC-LED-100W", uomCode: "PCS", orderedQty: 60, orderedBaseQty: 60, receivedBaseQty: 30, unitPrice: 385000 },
      { sku: "ELC-MCB-16A", uomCode: "PCS", orderedQty: 120, orderedBaseQty: 120, receivedBaseQty: 120, unitPrice: 68000 },
    ],
  },
  {
    code: "PO-WH01-202612-9004",
    warehouseCode: "WH01",
    supplierCode: "SUP-004",
    status: "RECEIVED",
    daysFromNow: -2,
    notes: "Perlengkapan APD gudang sudah diterima penuh",
    items: [
      { sku: "PPE-HLM-WHT", uomCode: "PCS", orderedQty: 80, orderedBaseQty: 80, receivedBaseQty: 80, unitPrice: 54000 },
      { sku: "PPE-GLV-NIT", uomCode: "PCS", orderedQty: 300, orderedBaseQty: 300, receivedBaseQty: 300, unitPrice: 14500 },
    ],
  },
  {
    code: "PO-WH01-202612-9005",
    warehouseCode: "WH01",
    supplierCode: "SUP-005",
    status: "CANCELLED",
    daysFromNow: 5,
    notes: "Dibatalkan karena pergantian spesifikasi pemasok",
    items: [
      { sku: "CHM-OIL-46", uomCode: "PCS", orderedQty: 25, orderedBaseQty: 25, receivedBaseQty: 0, unitPrice: 410000 },
    ],
  },
  {
    code: "PO-WH02-202612-9001",
    warehouseCode: "WH02",
    supplierCode: "SUP-001",
    status: "APPROVED",
    daysFromNow: 4,
    notes: "Pengadaan bahan kemasan cabang Surabaya",
    items: [
      { sku: "PKG-BOX-4030", uomCode: "PCS", orderedQty: 300, orderedBaseQty: 300, receivedBaseQty: 0, unitPrice: 8500 },
    ],
  },
];

const SAMPLE_DELIVERIES: readonly DeliverySeed[] = [
  {
    code: "INB-WH01-202612-9001",
    poCode: "PO-WH01-202612-9002",
    supplierDeliveryNote: "SJ-SUP002-2026-041",
    carrierName: "PT Logistik Nusantara",
    vehicleNumber: "B 9412 UYT",
    status: "SCHEDULED",
    notes: "Dijadwalkan tiba besok pagi di Dock 1",
  },
  {
    code: "INB-WH01-202612-9002",
    poCode: "PO-WH01-202612-9003",
    supplierDeliveryNote: "SJ-SUP003-2026-102",
    carrierName: "CV Ekspedisi Prima",
    vehicleNumber: "B 9821 KLA",
    status: "ARRIVED",
    notes: "Pengiriman tahap 2 (sisa 30 unit LED) telah tiba di dock",
  },
  {
    code: "INB-WH01-202612-9003",
    poCode: "PO-WH01-202612-9003",
    supplierDeliveryNote: "SJ-SUP003-2026-088",
    carrierName: "CV Ekspedisi Prima",
    vehicleNumber: "B 9821 KLA",
    status: "COMPLETED",
    notes: "Pengiriman tahap 1 selesai diterima",
  },
  {
    code: "INB-WH01-202612-9004",
    poCode: "PO-WH01-202612-9004",
    supplierDeliveryNote: "SJ-SUP004-2026-019",
    carrierName: "Armada Internal Pemasok",
    vehicleNumber: "D 8120 ABC",
    status: "COMPLETED",
    notes: "Seluruh APD diterima sesuai pesanan",
  },
  {
    code: "INB-WH02-202612-9001",
    poCode: "PO-WH02-202612-9001",
    supplierDeliveryNote: "SJ-SUP001-2026-210",
    carrierName: "PT Cargo Jawa Timur",
    vehicleNumber: "L 9034 GHJ",
    status: "ARRIVED",
    notes: "Menunggu proses penerimaan cabang Surabaya",
  },
  {
    code: "INB-WH01-202612-9005",
    poCode: "PO-WH01-202612-9002",
    supplierDeliveryNote: "SJ-SUP002-2026-045",
    carrierName: "PT Logistik Nusantara",
    vehicleNumber: "B 9412 UYT",
    status: "RECEIVING",
    notes: "Sedang dilakukan pemeriksaan fisik di Dock 1",
  },
  {
    code: "INB-WH01-202612-9006",
    poCode: "PO-WH01-202612-9002",
    supplierDeliveryNote: "SJ-SUP002-2026-039",
    carrierName: "PT Logistik Nusantara",
    vehicleNumber: "B 9001 ZZZ",
    status: "CANCELLED",
    notes: "Pengiriman dijadwal ulang oleh pemasok",
  },
];

export async function seedInbound(prisma: PrismaClient): Promise<void> {
  const actor = await prisma.user.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!actor) {
    console.log("Skipped inbound seed (no users exist yet).");
    return;
  }

  const [warehouses, suppliers, products] = await Promise.all([
    prisma.warehouse.findMany({
      where: { code: { in: ["WH01", "WH02"] } },
      select: { id: true, code: true },
    }),
    prisma.supplier.findMany({
      where: { code: { in: ["SUP-001", "SUP-002", "SUP-003", "SUP-004", "SUP-005"] } },
      select: { id: true, code: true },
    }),
    prisma.product.findMany({
      select: { id: true, sku: true },
    }),
  ]);

  const whByCode = new Map(warehouses.map((w) => [w.code, w.id]));
  const supByCode = new Map(suppliers.map((s) => [s.code, s.id]));
  const prodBySku = new Map(products.map((p) => [p.sku, p.id]));

  const poByCode = new Map<string, { id: string; warehouseId: string }>();

  for (const poSeed of SAMPLE_POS) {
    const warehouseId = whByCode.get(poSeed.warehouseCode);
    const supplierId = supByCode.get(poSeed.supplierCode);
    if (!warehouseId || !supplierId) continue;

    const expectedDate = new Date(
      Date.now() + poSeed.daysFromNow * 24 * 60 * 60 * 1000,
    );
    const isApproved =
      poSeed.status === "APPROVED" ||
      poSeed.status === "PARTIALLY_RECEIVED" ||
      poSeed.status === "RECEIVED";

    const itemsToCreate = poSeed.items
      .map((item) => {
        const productId = prodBySku.get(item.sku);
        if (!productId) return null;
        return {
          productId,
          uomCode: item.uomCode,
          orderedQty: item.orderedQty,
          orderedBaseQty: item.orderedBaseQty,
          receivedBaseQty: item.receivedBaseQty,
          unitPrice: item.unitPrice,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (itemsToCreate.length === 0) continue;

    const po = await prisma.purchaseOrder.upsert({
      where: { code: poSeed.code },
      create: {
        code: poSeed.code,
        warehouseId,
        supplierId,
        status: poSeed.status,
        expectedDate,
        notes: poSeed.notes,
        createdById: actor.id,
        approvedById: isApproved ? actor.id : null,
        approvedAt: isApproved ? new Date() : null,
        cancelledAt: poSeed.status === "CANCELLED" ? new Date() : null,
        items: { create: itemsToCreate },
      },
      update: {},
      select: { id: true, warehouseId: true },
    });

    poByCode.set(poSeed.code, po);
  }

  for (const delSeed of SAMPLE_DELIVERIES) {
    const po = poByCode.get(delSeed.poCode);
    if (!po) continue;

    await prisma.inboundDelivery.upsert({
      where: { code: delSeed.code },
      create: {
        code: delSeed.code,
        warehouseId: po.warehouseId,
        purchaseOrderId: po.id,
        supplierDeliveryNote: delSeed.supplierDeliveryNote,
        carrierName: delSeed.carrierName,
        vehicleNumber: delSeed.vehicleNumber,
        status: delSeed.status,
        arrivedAt: delSeed.status !== "SCHEDULED" ? new Date() : null,
        notes: delSeed.notes,
        registeredById: actor.id,
      },
      update: {},
    });
  }

  // Seed a sample in-progress receiving + open discrepancy on INB-WH01-202612-9005
  const receivingDelivery = await prisma.inboundDelivery.findUnique({
    where: { code: "INB-WH01-202612-9005" },
    include: {
      purchaseOrder: {
        include: { items: true },
      },
    },
  });
  if (receivingDelivery) {
    const [rcvLoc, qrtLoc] = await Promise.all([
      prisma.location.findFirst({
        where: {
          warehouseId: receivingDelivery.warehouseId,
          type: "RECEIVING",
          isActive: true,
        },
        select: { id: true },
      }),
      prisma.location.findFirst({
        where: {
          warehouseId: receivingDelivery.warehouseId,
          type: "QUARANTINE",
          isActive: true,
        },
        select: { id: true },
      }),
    ]);

    if (rcvLoc) {
      const sampleRcv = await prisma.receiving.upsert({
        where: { code: "RCV-WH01-202612-9001" },
        create: {
          code: "RCV-WH01-202612-9001",
          warehouseId: receivingDelivery.warehouseId,
          inboundDeliveryId: receivingDelivery.id,
          receivingLocationId: rcvLoc.id,
          quarantineLocationId: qrtLoc?.id ?? null,
          status: "IN_PROGRESS",
          notes: "Penerimaan sampel sedang berlangsung di Dock 1",
          receivedById: actor.id,
          items: {
            create: receivingDelivery.purchaseOrder.items.map((item) => ({
              purchaseOrderItemId: item.id,
              productId: item.productId,
              expectedBaseQty: item.orderedBaseQty,
              goodBaseQty: 0,
              quarantineBaseQty: 0,
            })),
          },
        },
        update: {},
        select: { id: true, warehouseId: true },
      });

      const firstItem = receivingDelivery.purchaseOrder.items[0];
      if (firstItem) {
        const existingDisc = await prisma.discrepancy.findFirst({
          where: {
            receivingId: sampleRcv.id,
            productId: firstItem.productId,
          },
          select: { id: true },
        });
        if (!existingDisc) {
          await prisma.discrepancy.create({
            data: {
              warehouseId: sampleRcv.warehouseId,
              receivingId: sampleRcv.id,
              productId: firstItem.productId,
              type: "SHORTAGE",
              expectedQty: firstItem.orderedBaseQty,
              actualQty: 1450,
              status: "OPEN",
              description: "Kekurangan 50 pcs baut saat penghitungan fisik di dock",
              reportedById: actor.id,
            },
          });
        }
      }
    }
  }

  // Seed sample PENDING and COMPLETED PutawayTasks on WH01 (matching RCV-01 stock)
  const wh01Id = whByCode.get("WH01");
  const boxId = prodBySku.get("PKG-BOX-4030");
  if (wh01Id && boxId) {
    const [rcv01, bin01] = await Promise.all([
      prisma.location.findFirst({
        where: { warehouseId: wh01Id, code: "RCV-01" },
        select: { id: true },
      }),
      prisma.location.findFirst({
        where: { warehouseId: wh01Id, code: "Z-A-01-R01-S01-B01" },
        select: { id: true },
      }),
    ]);

    if (rcv01 && bin01) {
      await prisma.putawayTask.upsert({
        where: { code: "PUT-WH01-202612-9001" },
        create: {
          code: "PUT-WH01-202612-9001",
          warehouseId: wh01Id,
          productId: boxId,
          fromLocationId: rcv01.id,
          expectedQty: 60,
          putawayQty: 0,
          status: "PENDING",
          notes: "Menunggu operator memindahkan kardus dari Dock 1 ke rak utama",
        },
        update: {},
      });

      await prisma.putawayTask.upsert({
        where: { code: "PUT-WH01-202612-9002" },
        create: {
          code: "PUT-WH01-202612-9002",
          warehouseId: wh01Id,
          productId: boxId,
          fromLocationId: rcv01.id,
          toLocationId: bin01.id,
          expectedQty: 40,
          putawayQty: 40,
          status: "COMPLETED",
          completedById: actor.id,
          completedAt: new Date(),
          notes: "Putaway selesai ke Bin A-01-R01-S01-B01",
        },
        update: {},
      });
    }
  }

  console.log(
    `Seeded inbound documents (${SAMPLE_POS.length} purchase orders, ${SAMPLE_DELIVERIES.length} inbound deliveries, sample receiving/discrepancy & putaway tasks).`,
  );
}
