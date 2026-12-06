import type { PrismaClient } from "@prisma/client";
import {
  postInventoryMovement,
  reserveInventory,
  transferInventory,
} from "../src/server/modules/inventory/inventory.service";
import type { StockStatusValue } from "../src/server/modules/inventory/inventory.schema";

interface OpeningStockSeed {
  key: string;
  warehouseCode: "WH01" | "WH02";
  locationCode: string;
  sku: string;
  status: StockStatusValue;
  qty: number;
  refCode: string;
  reason: string;
}

const OPENING_STOCK: readonly OpeningStockSeed[] = [
  // WH01 Storage bins — AVAILABLE
  { key: "wh01-01", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S01-B01", sku: "PKG-BOX-4030", status: "AVAILABLE", qty: 450, refCode: "GRN-WH01-202612-0001", reason: "Stok awal penerimaan kardus 40x30x30" },
  { key: "wh01-02", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S01-B02", sku: "PKG-TAPE-48", status: "AVAILABLE", qty: 320, refCode: "GRN-WH01-202612-0001", reason: "Stok awal penerimaan lakban bening" },
  { key: "wh01-03", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S01-B03", sku: "PKG-STR-500", status: "AVAILABLE", qty: 85, refCode: "GRN-WH01-202612-0001", reason: "Stok awal stretch film" },
  { key: "wh01-04", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S02-B01", sku: "FST-BLT-M8X40", status: "AVAILABLE", qty: 2400, refCode: "GRN-WH01-202612-0002", reason: "Stok awal baut hex M8x40" },
  { key: "wh01-05", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S02-B02", sku: "FST-NUT-M8", status: "AVAILABLE", qty: 3000, refCode: "GRN-WH01-202612-0002", reason: "Stok awal mur hex M8" },
  { key: "wh01-06", warehouseCode: "WH01", locationCode: "Z-A-01-R02-S01-B01", sku: "ELC-LED-100W", status: "AVAILABLE", qty: 64, refCode: "GRN-WH01-202612-0003", reason: "Stok awal lampu LED high bay 100W" },
  { key: "wh01-07", warehouseCode: "WH01", locationCode: "Z-A-01-R02-S01-B02", sku: "ELC-MCB-16A", status: "AVAILABLE", qty: 180, refCode: "GRN-WH01-202612-0003", reason: "Stok awal MCB 1P 16A" },
  { key: "wh01-08", warehouseCode: "WH01", locationCode: "Z-B-01-R01-B01", sku: "PPE-HLM-WHT", status: "AVAILABLE", qty: 140, refCode: "GRN-WH01-202612-0004", reason: "Stok awal helm safety putih" },
  { key: "wh01-09", warehouseCode: "WH01", locationCode: "Z-B-01-R01-B02", sku: "PPE-GLV-NIT", status: "AVAILABLE", qty: 500, refCode: "GRN-WH01-202612-0004", reason: "Stok awal sarung tangan nitril" },
  { key: "wh01-10", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S01-B01", sku: "TLS-WRN-SET", status: "AVAILABLE", qty: 35, refCode: "GRN-WH01-202612-0005", reason: "Stok awal kunci pas ring set" },
  { key: "wh01-11", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S01-B02", sku: "CHM-OIL-46", status: "AVAILABLE", qty: 40, refCode: "GRN-WH01-202612-0005", reason: "Stok awal oli hidrolik ISO VG 46" },
  { key: "wh01-12", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S01-B03", sku: "PLB-PVC-2IN", status: "AVAILABLE", qty: 120, refCode: "GRN-WH01-202612-0006", reason: "Stok awal pipa PVC 2 inci" },
  { key: "wh01-13", warehouseCode: "WH01", locationCode: "Z-A-01-R01-S02-B01", sku: "OFF-LBL-100X50", status: "AVAILABLE", qty: 260, refCode: "GRN-WH01-202612-0006", reason: "Stok awal label thermal 100x50mm" },
  { key: "wh01-14", warehouseCode: "WH01", locationCode: "Z-A-01-R02-S01-B01", sku: "SPR-BRG-6205", status: "AVAILABLE", qty: 190, refCode: "GRN-WH01-202612-0007", reason: "Stok awal bearing 6205-2RS" },
  { key: "wh01-15", warehouseCode: "WH01", locationCode: "Z-B-01-R01-B01", sku: "MHE-PLT-1210", status: "AVAILABLE", qty: 55, refCode: "GRN-WH01-202612-0007", reason: "Stok awal pallet plastik 120x100cm" },

  // WH01 Operational buckets — QUARANTINE, DAMAGED, STAGED, IN_TRANSIT
  { key: "wh01-qrt-01", warehouseCode: "WH01", locationCode: "QRT-01", sku: "ELC-LED-100W", status: "QUARANTINE", qty: 6, refCode: "GRN-WH01-202612-0003", reason: "Menunggu inspeksi QC kemasan penyok" },
  { key: "wh01-qrt-02", warehouseCode: "WH01", locationCode: "QRT-02", sku: "PPE-HLM-WHT", status: "QUARANTINE", qty: 8, refCode: "GRN-WH01-202612-0004", reason: "Retur pelanggan menunggu pemeriksaan" },
  { key: "wh01-dmg-01", warehouseCode: "WH01", locationCode: "DMG-01", sku: "PKG-BOX-4030", status: "DAMAGED", qty: 15, refCode: "GRN-WH01-202612-0001", reason: "Kardus basah saat pembongkaran" },
  { key: "wh01-dmg-02", warehouseCode: "WH01", locationCode: "DMG-02", sku: "CHM-OIL-46", status: "DAMAGED", qty: 2, refCode: "GRN-WH01-202612-0005", reason: "Segel jerigen bocor" },
  { key: "wh01-stg-01", warehouseCode: "WH01", locationCode: "STG-01", sku: "PKG-TAPE-48", status: "STAGED", qty: 40, refCode: "DO-WH01-202612-0001", reason: "Siap muat pengiriman pagi" },
  { key: "wh01-stg-02", warehouseCode: "WH01", locationCode: "STG-02", sku: "FST-BLT-M8X40", status: "STAGED", qty: 200, refCode: "DO-WH01-202612-0002", reason: "Siap muat pesanan proyek" },
  { key: "wh01-trn-01", warehouseCode: "WH01", locationCode: "DSP-01", sku: "OFF-LBL-100X50", status: "IN_TRANSIT", qty: 30, refCode: "TRF-WH01-202612-0001", reason: "Transfer dalam perjalanan ke cabang Surabaya" },

  // WH01 Receiving dock stock awaiting putaway (plus a completed putaway below)
  { key: "wh01-rcv-01", warehouseCode: "WH01", locationCode: "RCV-01", sku: "PKG-BOX-4030", status: "AVAILABLE", qty: 100, refCode: "GRN-WH01-202612-0008", reason: "Penerimaan baru di dock 1" },
  { key: "wh01-rcv-02", warehouseCode: "WH01", locationCode: "RCV-02", sku: "CLN-FLR-5L", status: "AVAILABLE", qty: 48, refCode: "GRN-WH01-202612-0008", reason: "Penerimaan cairan pembersih di dock 2" },

  // WH02 Branch warehouse stock
  { key: "wh02-01", warehouseCode: "WH02", locationCode: "Z-A-B01", sku: "PKG-BOX-4030", status: "AVAILABLE", qty: 210, refCode: "GRN-WH02-202612-0001", reason: "Stok awal cabang Surabaya" },
  { key: "wh02-02", warehouseCode: "WH02", locationCode: "Z-A-B02", sku: "PKG-TAPE-48", status: "AVAILABLE", qty: 160, refCode: "GRN-WH02-202612-0001", reason: "Stok awal lakban cabang Surabaya" },
  { key: "wh02-03", warehouseCode: "WH02", locationCode: "Z-A-B01", sku: "PPE-GLV-NIT", status: "AVAILABLE", qty: 250, refCode: "GRN-WH02-202612-0002", reason: "Stok awal sarung tangan cabang Surabaya" },
  { key: "wh02-qrt-01", warehouseCode: "WH02", locationCode: "QRT-01", sku: "SPR-BRG-6205", status: "QUARANTINE", qty: 12, refCode: "GRN-WH02-202612-0002", reason: "Karantina QC cabang Surabaya" },
  { key: "wh02-dmg-01", warehouseCode: "WH02", locationCode: "DMG-01", sku: "PKG-TAPE-48", status: "DAMAGED", qty: 4, refCode: "GRN-WH02-202612-0001", reason: "Kemasan rusak saat pengiriman" },
];

export async function seedInventory(prisma: PrismaClient): Promise<void> {
  const warehouses = await prisma.warehouse.findMany({
    where: { code: { in: ["WH01", "WH02"] } },
    select: { id: true, code: true },
  });
  const whByCode = new Map(warehouses.map((w) => [w.code, w.id]));

  const locations = await prisma.location.findMany({
    where: { warehouseId: { in: warehouses.map((w) => w.id) } },
    select: { id: true, warehouseId: true, code: true },
  });
  const locByKey = new Map(
    locations.map((l) => [`${l.warehouseId}:${l.code}`, l.id]),
  );

  const skus = Array.from(new Set(OPENING_STOCK.map((s) => s.sku)));
  const products = await prisma.product.findMany({
    where: { sku: { in: skus } },
    select: { id: true, sku: true },
  });
  const prodBySku = new Map(products.map((p) => [p.sku, p.id]));

  const openingKeys = OPENING_STOCK.map((r) => `seed:inv:opening:${r.key}`);
  const existingOpening = await prisma.inventoryMovement.findMany({
    where: { idempotencyKey: { in: openingKeys } },
    select: { idempotencyKey: true },
  });
  const existingKeySet = new Set(existingOpening.map((m) => m.idempotencyKey));

  let postedCount = 0;

  for (const row of OPENING_STOCK) {
    const idempotencyKey = `seed:inv:opening:${row.key}`;
    if (existingKeySet.has(idempotencyKey)) continue;

    const warehouseId = whByCode.get(row.warehouseCode);
    const productId = prodBySku.get(row.sku);
    if (!warehouseId || !productId) continue;

    const locationId = locByKey.get(`${warehouseId}:${row.locationCode}`);
    if (!locationId) continue;

    const res = await postInventoryMovement(
      {
        warehouseId,
        locationId,
        productId,
        movementType: "INBOUND_RECEIPT",
        status: row.status,
        qtyDelta: row.qty,
        referenceType: "SEED_OPENING",
        referenceId: `seed-${row.key}`,
        referenceCode: row.refCode,
        idempotencyKey,
        reason: row.reason,
      },
      prisma,
    );
    if (!res.duplicated) {
      postedCount += 1;
    }
  }

  // Sample putaway transfer from RCV-01 -> Z-A-01-R01-S01-B01 (40 PCS of PKG-BOX-4030)
  const wh01Id = whByCode.get("WH01");
  const boxId = prodBySku.get("PKG-BOX-4030");
  const tapeId = prodBySku.get("PKG-TAPE-48");
  if (wh01Id && boxId) {
    const rcv01 = locByKey.get(`${wh01Id}:RCV-01`);
    const bin01 = locByKey.get(`${wh01Id}:Z-A-01-R01-S01-B01`);
    if (rcv01 && bin01) {
      await transferInventory(
        {
          warehouseId: wh01Id,
          fromLocationId: rcv01,
          toLocationId: bin01,
          productId: boxId,
          fromStatus: "AVAILABLE",
          toStatus: "AVAILABLE",
          qty: 40,
          movementType: "PUTAWAY",
          referenceType: "PUTAWAY_TASK",
          referenceId: "seed-put-0001",
          referenceCode: "PUT-WH01-202612-0001",
          idempotencyKey: "seed:inv:putaway:wh01-01",
          reason: "Putaway sebagian penerimaan ke rak penyimpanan utama",
        },
        prisma,
      );
    }

    // Sample active reservations on AVAILABLE stock
    if (bin01) {
      await reserveInventory(
        {
          warehouseId: wh01Id,
          locationId: bin01,
          productId: boxId,
          referenceType: "SALES_ORDER",
          referenceId: "seed-so-0001",
          qty: 50,
          idempotencyKey: "seed:inv:reserve:wh01-box-01",
        },
        prisma,
      );
    }
  }

  if (wh01Id && tapeId) {
    const bin02 = locByKey.get(`${wh01Id}:Z-A-01-R01-S01-B02`);
    if (bin02) {
      await reserveInventory(
        {
          warehouseId: wh01Id,
          locationId: bin02,
          productId: tapeId,
          referenceType: "SALES_ORDER",
          referenceId: "seed-so-0002",
          qty: 25,
          idempotencyKey: "seed:inv:reserve:wh01-tape-01",
        },
        prisma,
      );
    }
  }

  console.log(
    `Seeded inventory foundation (${postedCount} new opening movements; ${OPENING_STOCK.length} total seed definitions).`,
  );
}
