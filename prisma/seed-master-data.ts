import type {
  BarcodeType,
  LocationLevel,
  LocationType,
  PrismaClient,
} from "@prisma/client";

interface LocationSeed {
  code: string;
  name: string;
  level: LocationLevel;
  type: LocationType;
  parentCode?: string;
}

interface CategorySeed {
  code: string;
  name: string;
  description: string;
}

interface ProductSeed {
  sku: string;
  name: string;
  description: string;
  categoryCode: string;
  baseUom: string;
  minStock: number;
  uoms?: Array<{ uomCode: string; conversionFactor: number }>;
  barcodes: Array<{
    code: string;
    barcodeType: BarcodeType;
    uomCode: string;
    isPrimary: boolean;
  }>;
}

interface PartnerSeed {
  code: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
}

const WH01_LOCATIONS: readonly LocationSeed[] = [
  // Non-storage operational zones (all 5 non-storage types)
  { code: "RCV-01", name: "Dock Penerimaan 1", level: "ZONE", type: "RECEIVING" },
  { code: "RCV-02", name: "Dock Penerimaan 2", level: "ZONE", type: "RECEIVING" },
  { code: "QRT-01", name: "Area Karantina QC 1", level: "ZONE", type: "QUARANTINE" },
  { code: "QRT-02", name: "Area Karantina Retur", level: "ZONE", type: "QUARANTINE" },
  { code: "STG-01", name: "Area Staging Outbound 1", level: "ZONE", type: "STAGING" },
  { code: "STG-02", name: "Area Staging Outbound 2", level: "ZONE", type: "STAGING" },
  { code: "DSP-01", name: "Dock Pengiriman 1", level: "ZONE", type: "DISPATCH" },
  { code: "DSP-02", name: "Dock Pengiriman 2", level: "ZONE", type: "DISPATCH" },
  { code: "DMG-01", name: "Area Barang Rusak 1", level: "ZONE", type: "DAMAGED" },
  { code: "DMG-02", name: "Area Barang Rusak 2", level: "ZONE", type: "DAMAGED" },

  // Storage Zone A — full 5-level hierarchy (ZONE -> AISLE -> RACK -> SHELF -> BIN)
  { code: "Z-A", name: "Zona A — Penyimpanan Umum", level: "ZONE", type: "STORAGE" },
  { code: "Z-A-01", name: "Lorong A-01", level: "AISLE", type: "STORAGE", parentCode: "Z-A" },
  { code: "Z-A-01-R01", name: "Rak A-01-R01", level: "RACK", type: "STORAGE", parentCode: "Z-A-01" },
  { code: "Z-A-01-R01-S01", name: "Tingkat 1 — Rak R01", level: "SHELF", type: "STORAGE", parentCode: "Z-A-01-R01" },
  { code: "Z-A-01-R01-S01-B01", name: "Bin A-01-R01-S01-B01", level: "BIN", type: "STORAGE", parentCode: "Z-A-01-R01-S01" },
  { code: "Z-A-01-R01-S01-B02", name: "Bin A-01-R01-S01-B02", level: "BIN", type: "STORAGE", parentCode: "Z-A-01-R01-S01" },
  { code: "Z-A-01-R01-S01-B03", name: "Bin A-01-R01-S01-B03", level: "BIN", type: "STORAGE", parentCode: "Z-A-01-R01-S01" },
  { code: "Z-A-01-R01-S02", name: "Tingkat 2 — Rak R01", level: "SHELF", type: "STORAGE", parentCode: "Z-A-01-R01" },
  { code: "Z-A-01-R01-S02-B01", name: "Bin A-01-R01-S02-B01", level: "BIN", type: "STORAGE", parentCode: "Z-A-01-R01-S02" },
  { code: "Z-A-01-R01-S02-B02", name: "Bin A-01-R01-S02-B02", level: "BIN", type: "STORAGE", parentCode: "Z-A-01-R01-S02" },
  { code: "Z-A-01-R02", name: "Rak A-01-R02", level: "RACK", type: "STORAGE", parentCode: "Z-A-01" },
  { code: "Z-A-01-R02-S01", name: "Tingkat 1 — Rak R02", level: "SHELF", type: "STORAGE", parentCode: "Z-A-01-R02" },
  { code: "Z-A-01-R02-S01-B01", name: "Bin A-01-R02-S01-B01", level: "BIN", type: "STORAGE", parentCode: "Z-A-01-R02-S01" },
  { code: "Z-A-01-R02-S01-B02", name: "Bin A-01-R02-S01-B02", level: "BIN", type: "STORAGE", parentCode: "Z-A-01-R02-S01" },

  // Storage Zone B — Heavy/Pallet storage (4-level: ZONE -> AISLE -> RACK -> BIN)
  { code: "Z-B", name: "Zona B — Pallet & Barang Berat", level: "ZONE", type: "STORAGE" },
  { code: "Z-B-01", name: "Lorong B-01", level: "AISLE", type: "STORAGE", parentCode: "Z-B" },
  { code: "Z-B-01-R01", name: "Rak Pallet B-01-R01", level: "RACK", type: "STORAGE", parentCode: "Z-B-01" },
  { code: "Z-B-01-R01-B01", name: "Slot Pallet B-01-R01-B01", level: "BIN", type: "STORAGE", parentCode: "Z-B-01-R01" },
  { code: "Z-B-01-R01-B02", name: "Slot Pallet B-01-R01-B02", level: "BIN", type: "STORAGE", parentCode: "Z-B-01-R01" },
];

const WH02_LOCATIONS: readonly LocationSeed[] = [
  { code: "RCV-01", name: "Dock Penerimaan Surabaya", level: "ZONE", type: "RECEIVING" },
  { code: "QRT-01", name: "Area Karantina Surabaya", level: "ZONE", type: "QUARANTINE" },
  { code: "STG-01", name: "Area Staging Surabaya", level: "ZONE", type: "STAGING" },
  { code: "DSP-01", name: "Dock Pengiriman Surabaya", level: "ZONE", type: "DISPATCH" },
  { code: "DMG-01", name: "Area Barang Rusak Surabaya", level: "ZONE", type: "DAMAGED" },
  { code: "Z-A", name: "Zona A — Penyimpanan Cabang", level: "ZONE", type: "STORAGE" },
  { code: "Z-A-B01", name: "Bin Utama A-01", level: "BIN", type: "STORAGE", parentCode: "Z-A" },
  { code: "Z-A-B02", name: "Bin Utama A-02", level: "BIN", type: "STORAGE", parentCode: "Z-A" },
];

const CATEGORIES: readonly CategorySeed[] = [
  { code: "CAT-PKG", name: "Packaging & Consumables", description: "Kardus pengiriman, lakban, stretch film, dan bubble wrap." },
  { code: "CAT-FST", name: "Fasteners & Hardware", description: "Baut, mur, ring, sekrup, dan angkur industri." },
  { code: "CAT-ELC", name: "Electrical & Lighting", description: "Kabel listrik, MCB, konektor, dan lampu LED industri." },
  { code: "CAT-PPE", name: "Safety & PPE", description: "Alat pelindung diri: helm proyek, sarung tangan, rompi, sepatu safety." },
  { code: "CAT-TLS", name: "Hand & Power Tools", description: "Peralatan kerja manual dan perkakas listrik." },
  { code: "CAT-CHM", name: "Industrial Chemicals & Lubricants", description: "Oli hidrolik, pelumas, grease, dan cairan pembersih teknik." },
  { code: "CAT-PLB", name: "Plumbing & Piping", description: "Pipa PVC, katup, fitting elbow, dan seal tape." },
  { code: "CAT-MAT", name: "Raw Materials", description: "Pelat baja, aluminium profil, dan bahan baku produksi." },
  { code: "CAT-MHE", name: "Material Handling Equipment", description: "Pallet plastik, roda troli, dan suku cadang hand pallet." },
  { code: "CAT-CLN", name: "Janitorial & Cleaning Supplies", description: "Cairan pembersih lantai gudang, lap majun, dan kantong sampah." },
  { code: "CAT-OFF", name: "Office & Labeling Supplies", description: "Kertas label thermal, ribbon barcode, dan perlengkapan administrasi." },
  { code: "CAT-SPR", name: "Machinery Spare Parts", description: "Bearing, V-belt, filter oli, dan seal karet mesin." },
];

const PRODUCTS: readonly ProductSeed[] = [
  {
    sku: "PKG-BOX-4030",
    name: "Kardus Corrugated Double Wall 40x30x30 cm",
    description: "Kardus pengiriman standar ekspor 2 lapis.",
    categoryCode: "CAT-PKG",
    baseUom: "PCS",
    minStock: 200,
    uoms: [{ uomCode: "BDL", conversionFactor: 20 }],
    barcodes: [
      { code: "8990001000011", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true },
      { code: "8990001000012", barcodeType: "EAN13", uomCode: "BDL", isPrimary: false },
    ],
  },
  {
    sku: "PKG-BOX-6040",
    name: "Kardus Corrugated Double Wall 60x40x40 cm",
    description: "Kardus ukuran besar untuk pengiriman multi-item.",
    categoryCode: "CAT-PKG",
    baseUom: "PCS",
    minStock: 100,
    uoms: [{ uomCode: "BDL", conversionFactor: 10 }],
    barcodes: [{ code: "8990001000028", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "PKG-TAPE-48C",
    name: "Lakban OPP Bening 48mm x 90 Yard",
    description: "Lakban perekat kuat untuk segel kardus.",
    categoryCode: "CAT-PKG",
    baseUom: "ROLL",
    minStock: 120,
    uoms: [
      { uomCode: "SLOP", conversionFactor: 6 },
      { uomCode: "CTN", conversionFactor: 72 },
    ],
    barcodes: [
      { code: "8990001000035", barcodeType: "EAN13", uomCode: "ROLL", isPrimary: true },
      { code: "8990001000036", barcodeType: "EAN13", uomCode: "CTN", isPrimary: false },
    ],
  },
  {
    sku: "PKG-FILM-500",
    name: "Stretch Film Wrapping 50cm x 300m (17 Micron)",
    description: "Plastik wrapping pallet untuk stabilisasi muatan.",
    categoryCode: "CAT-PKG",
    baseUom: "ROLL",
    minStock: 40,
    uoms: [{ uomCode: "CTN", conversionFactor: 6 }],
    barcodes: [{ code: "8990001000042", barcodeType: "EAN13", uomCode: "ROLL", isPrimary: true }],
  },
  {
    sku: "PKG-BUB-125",
    name: "Bubble Wrap Roll 125cm x 50m",
    description: "Pelindung benturan untuk barang pecah belah.",
    categoryCode: "CAT-PKG",
    baseUom: "ROLL",
    minStock: 15,
    barcodes: [{ code: "SW-PKGBUB125-0001", barcodeType: "INTERNAL", uomCode: "ROLL", isPrimary: true }],
  },
  {
    sku: "FST-BLT-M8X40",
    name: "Baut Hex Stainless M8 x 40mm (SUS304)",
    description: "Baut kepala segi enam tahan karat.",
    categoryCode: "CAT-FST",
    baseUom: "PCS",
    minStock: 500,
    uoms: [{ uomCode: "BOX", conversionFactor: 100 }],
    barcodes: [
      { code: "8990002000018", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true },
      { code: "8990002000019", barcodeType: "EAN13", uomCode: "BOX", isPrimary: false },
    ],
  },
  {
    sku: "FST-NUT-M8",
    name: "Mur Hex Stainless M8 (SUS304)",
    description: "Mur pasangan baut M8 standar DIN 934.",
    categoryCode: "CAT-FST",
    baseUom: "PCS",
    minStock: 500,
    uoms: [{ uomCode: "BOX", conversionFactor: 200 }],
    barcodes: [{ code: "8990002000025", barcodeType: "EAN13", uomCode: "BOX", isPrimary: true }],
  },
  {
    sku: "FST-ANC-M12",
    name: "Dynabolt / Sleeve Anchor M12 x 100mm",
    description: "Angkur beton untuk pemasangan rak gudang.",
    categoryCode: "CAT-FST",
    baseUom: "PCS",
    minStock: 200,
    uoms: [{ uomCode: "BOX", conversionFactor: 50 }],
    barcodes: [{ code: "8990002000032", barcodeType: "EAN13", uomCode: "BOX", isPrimary: true }],
  },
  {
    sku: "ELC-NYM-3X25",
    name: "Kabel Listrik NYM 3 x 2.5mm (Roll 50m)",
    description: "Kabel tembaga SNI untuk instalasi gudang.",
    categoryCode: "CAT-ELC",
    baseUom: "ROLL",
    minStock: 10,
    barcodes: [{ code: "8990003000015", barcodeType: "EAN13", uomCode: "ROLL", isPrimary: true }],
  },
  {
    sku: "ELC-MCB-16A",
    name: "MCB 1 Phase 16A Curve C 6kA",
    description: "Miniature Circuit Breaker proteksi arus lebih.",
    categoryCode: "CAT-ELC",
    baseUom: "PCS",
    minStock: 30,
    uoms: [{ uomCode: "BOX", conversionFactor: 12 }],
    barcodes: [{ code: "8990003000022", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "ELC-LED-100W",
    name: "Lampu High Bay LED Gudang 100W IP65",
    description: "Lampu gantung gudang hemat energi 6500K.",
    categoryCode: "CAT-ELC",
    baseUom: "PCS",
    minStock: 12,
    uoms: [{ uomCode: "CTN", conversionFactor: 4 }],
    barcodes: [{ code: "8990003000039", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "PPE-HLM-YLW",
    name: "Helm Proyek Safety Kuning SNI + Inner Fastrack",
    description: "Helm keselamatan kerja standar gudang & proyek.",
    categoryCode: "CAT-PPE",
    baseUom: "PCS",
    minStock: 25,
    uoms: [{ uomCode: "CTN", conversionFactor: 20 }],
    barcodes: [{ code: "8990004000012", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "PPE-GLV-NIT",
    name: "Sarung Tangan Kerja Nitrile Coated Size L",
    description: "Sarung tangan anti-slip untuk bongkar muat.",
    categoryCode: "CAT-PPE",
    baseUom: "PAIR",
    minStock: 100,
    uoms: [{ uomCode: "DOZ", conversionFactor: 12 }],
    barcodes: [{ code: "8990004000029", barcodeType: "EAN13", uomCode: "PAIR", isPrimary: true }],
  },
  {
    sku: "PPE-VST-HVS",
    name: "Rompi Safety Hi-Vis Reflektif Oranye",
    description: "Rompi visibilitas tinggi untuk operator forklift & dock.",
    categoryCode: "CAT-PPE",
    baseUom: "PCS",
    minStock: 30,
    barcodes: [{ code: "8990004000036", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "TLS-WRN-SET",
    name: "Kunci Ring Pas Set 8–24mm (14 Pcs)",
    description: "Set kunci kombinasi baja Chrome Vanadium.",
    categoryCode: "CAT-TLS",
    baseUom: "SET",
    minStock: 8,
    barcodes: [{ code: "8990005000019", barcodeType: "EAN13", uomCode: "SET", isPrimary: true }],
  },
  {
    sku: "TLS-CUT-HD",
    name: "Cutter Heavy Duty 18mm Auto-Lock",
    description: "Pisau pemotong kardus & strapping band.",
    categoryCode: "CAT-TLS",
    baseUom: "PCS",
    minStock: 40,
    uoms: [{ uomCode: "BOX", conversionFactor: 12 }],
    barcodes: [{ code: "8990005000026", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "TLS-DRL-18V",
    name: "Bor Cordless Impact 18V Brushless + 2 Baterai",
    description: "Mesin bor tanpa kabel untuk perawatan rak & mesin.",
    categoryCode: "CAT-TLS",
    baseUom: "UNIT",
    minStock: 4,
    barcodes: [{ code: "8990005000033", barcodeType: "EAN13", uomCode: "UNIT", isPrimary: true }],
  },
  {
    sku: "CHM-OIL-46",
    name: "Oli Hidrolik ISO VG 46 (Pail 20 Liter)",
    description: "Oli hidrolik untuk forklift dan hand stacker.",
    categoryCode: "CAT-CHM",
    baseUom: "PAIL",
    minStock: 10,
    barcodes: [{ code: "8990006000016", barcodeType: "EAN13", uomCode: "PAIL", isPrimary: true }],
  },
  {
    sku: "CHM-GRS-MP",
    name: "Multi-Purpose Lithium Grease 500g",
    description: "Pelumas bearing dan engsel pintu gudang.",
    categoryCode: "CAT-CHM",
    baseUom: "CAN",
    minStock: 24,
    uoms: [{ uomCode: "CTN", conversionFactor: 24 }],
    barcodes: [{ code: "8990006000023", barcodeType: "EAN13", uomCode: "CAN", isPrimary: true }],
  },
  {
    sku: "PLB-PVC-2IN",
    name: "Pipa PVC AW 2 Inch (Batang 4 Meter)",
    description: "Pipa saluran air tekanan tinggi.",
    categoryCode: "CAT-PLB",
    baseUom: "PCS",
    minStock: 30,
    barcodes: [{ code: "SW-PLBPVC2IN-0001", barcodeType: "INTERNAL", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "PLB-VLV-1IN",
    name: "Ball Valve Kuningan 1 Inch Drat Dalam",
    description: "Katup buka-tutup saluran air & angin.",
    categoryCode: "CAT-PLB",
    baseUom: "PCS",
    minStock: 20,
    uoms: [{ uomCode: "BOX", conversionFactor: 10 }],
    barcodes: [{ code: "8990007000020", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "MAT-ALU-4040",
    name: "Aluminium Extrusion Profile 40x40mm (3 Meter)",
    description: "Profil aluminium untuk rangka meja kerja & jig.",
    categoryCode: "CAT-MAT",
    baseUom: "PCS",
    minStock: 25,
    barcodes: [{ code: "SW-MATALU4040-001", barcodeType: "INTERNAL", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "MHE-PLT-1210",
    name: "Pallet Plastik Heavy Duty 120x100x15 cm (4-Way)",
    description: "Pallet plastik kapasitas dinamis 1.5 ton.",
    categoryCode: "CAT-MHE",
    baseUom: "PCS",
    minStock: 50,
    barcodes: [{ code: "SW-MHEPLT1210-001", barcodeType: "INTERNAL", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "MHE-WHL-PU80",
    name: "Roda Forklift/Hand Pallet Polyurethane 80x70mm",
    description: "Roda pengganti hand pallet beban berat.",
    categoryCode: "CAT-MHE",
    baseUom: "PCS",
    minStock: 16,
    uoms: [{ uomCode: "SET", conversionFactor: 4 }],
    barcodes: [{ code: "8990009000017", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
  {
    sku: "CLN-FLR-5L",
    name: "Cairan Pembersih Lantai Epoxy Gudang 5L",
    description: "Degreaser lantai industri rendah busa.",
    categoryCode: "CAT-CLN",
    baseUom: "JRG",
    minStock: 12,
    uoms: [{ uomCode: "CTN", conversionFactor: 4 }],
    barcodes: [{ code: "8990010000013", barcodeType: "EAN13", uomCode: "JRG", isPrimary: true }],
  },
  {
    sku: "OFF-LBL-100150",
    name: "Label Thermal Barcode 100x150mm (Roll 500 Pcs)",
    description: "Stiker label pengiriman & label bin gudang.",
    categoryCode: "CAT-OFF",
    baseUom: "ROLL",
    minStock: 50,
    uoms: [{ uomCode: "CTN", conversionFactor: 20 }],
    barcodes: [
      { code: "8990011000010", barcodeType: "EAN13", uomCode: "ROLL", isPrimary: true },
      { code: "8990011000011", barcodeType: "EAN13", uomCode: "CTN", isPrimary: false },
    ],
  },
  {
    sku: "OFF-RBN-110",
    name: "Ribbon Thermal Transfer Wax 110mm x 300m",
    description: "Pita cetak label barcode tahan gesek.",
    categoryCode: "CAT-OFF",
    baseUom: "ROLL",
    minStock: 20,
    uoms: [{ uomCode: "BOX", conversionFactor: 10 }],
    barcodes: [{ code: "8990011000027", barcodeType: "EAN13", uomCode: "ROLL", isPrimary: true }],
  },
  {
    sku: "SPR-BRG-6205",
    name: "Deep Groove Ball Bearing 6205-2RS",
    description: "Bearing sealed standar untuk conveyor & motor.",
    categoryCode: "CAT-SPR",
    baseUom: "PCS",
    minStock: 40,
    uoms: [{ uomCode: "BOX", conversionFactor: 10 }],
    barcodes: [{ code: "8990012000017", barcodeType: "EAN13", uomCode: "PCS", isPrimary: true }],
  },
];

const SUPPLIERS: readonly PartnerSeed[] = [
  { code: "SUP-001", name: "PT Kemasan Nusantara Sejahtera", contactName: "Hendra Wijaya", email: "sales@kemasan-nusantara.example.com", phone: "+62 21 555-0101", address: "Kawasan Industri Jababeka II Blok C-12, Cikarang" },
  { code: "SUP-002", name: "PT Baja Fastener Indonesia", contactName: "Rina Kusuma", email: "order@bajafastener.example.com", phone: "+62 21 555-0102", address: "Jl. Raya Bekasi KM 22 No. 45, Jakarta Timur" },
  { code: "SUP-003", name: "CV Surya Elektrik Mandiri", contactName: "Budi Santoso", email: "cs@suryaelektrik.example.com", phone: "+62 21 555-0103", address: "Pertokoan Kenari Mas Lt. 2 No. 18, Jakarta Pusat" },
  { code: "SUP-004", name: "PT Proteksi Kerja Utama", contactName: "Dewi Lestari", email: "sales@proteksikerja.example.com", phone: "+62 21 555-0104", address: "Kawasan Industri MM2100 Blok E-04, Bekasi" },
  { code: "SUP-005", name: "PT Perkakas Teknik Jaya", contactName: "Agus Pratama", email: "sales@perkakasteknik.example.com", phone: "+62 21 555-0105", address: "Jl. Hayam Wuruk No. 88, Jakarta Barat" },
  { code: "SUP-006", name: "PT Pelumas Industri Nusantara", contactName: "Taufik Hidayat", email: "b2b@pelumasindustri.example.com", phone: "+62 21 555-0106", address: "Jl. Raya Narogong KM 15, Cileungsi" },
  { code: "SUP-007", name: "CV Pipa Makmur Sentosa", contactName: "Lina Marlina", email: "order@pipamakmur.example.com", phone: "+62 31 555-0107", address: "Kawasan Industri SIER Blok R-09, Surabaya" },
  { code: "SUP-008", name: "PT Logam Aluminium Prima", contactName: "Eko Susanto", email: "sales@logamaluminium.example.com", phone: "+62 21 555-0108", address: "Kawasan Industri Cikupa Mas, Tangerang" },
  { code: "SUP-009", name: "PT Pallet & Logistik Abadi", contactName: "Yusuf Rahman", email: "info@palletabadi.example.com", phone: "+62 21 555-0109", address: "Jl. Raya Karawang Barat KM 4, Karawang" },
  { code: "SUP-010", name: "CV Bersih Industri Sejati", contactName: "Siti Aminah", email: "sales@bersihindustri.example.com", phone: "+62 22 555-0110", address: "Jl. Soekarno Hatta No. 312, Bandung" },
  { code: "SUP-011", name: "PT Label & Auto-ID Solusi", contactName: "Kevin Tanuwijaya", email: "support@labelautoid.example.com", phone: "+62 21 555-0111", address: "Ruko Mangga Dua Square Blok B-21, Jakarta Utara" },
  { code: "SUP-012", name: "PT Suku Cadang Presisi", contactName: "Darmawan Putra", email: "sales@sukucadangpresisi.example.com", phone: "+62 21 555-0112", address: "Kawasan Industri Delta Silicon 3, Cikarang" },
  { code: "SUP-013", name: "PT Plastik Packaging Raya", contactName: "Nadia Putri", email: "order@plastikraya.example.com", phone: "+62 31 555-0113", address: "Jl. Raya Margomulyo No. 77, Surabaya" },
  { code: "SUP-014", name: "CV Mitra Mekanikal Teknik", contactName: "Rudi Hartono", email: "sales@mitramekanikal.example.com", phone: "+62 24 555-0114", address: "Kawasan Industri Candi Blok G-03, Semarang" },
  { code: "SUP-015", name: "PT Kabel & Panel Nusantara", contactName: "Andi Kurniawan", email: "procurement@kabelpanel.example.com", phone: "+62 21 555-0115", address: "Jl. Daan Mogot KM 18, Tangerang" },
  { code: "SUP-016", name: "PT Global Safety Equipment", contactName: "Maya Sari", email: "sales@globalsafety.example.com", phone: "+62 21 555-0116", address: "Kawasan Industri Pulogadung Blok J-08, Jakarta Timur" },
];

const CUSTOMERS: readonly PartnerSeed[] = [
  { code: "CUST-001", name: "PT Manufaktur Otomotif Jaya", contactName: "Bambang Sudjatmiko", email: "receiving@otomotifjaya.example.com", phone: "+62 21 555-0201", address: "Kawasan Industri KIIC Lot A-05, Karawang" },
  { code: "CUST-002", name: "PT Retail Distribusi Modern", contactName: "Clarissa Halim", email: "dc@retailmodern.example.com", phone: "+62 21 555-0202", address: "Jl. Kamal Muara Raya No. 19, Jakarta Utara" },
  { code: "CUST-003", name: "CV Karya Konstruksi Mandiri", contactName: "Fajar Nugroho", email: "logistik@karyakonstruksi.example.com", phone: "+62 22 555-0203", address: "Jl. Pahlawan No. 54, Bandung" },
  { code: "CUST-004", name: "PT Pangan Sejahtera Abadi", contactName: "Ratna Dewi", email: "warehouse@pangansejahtera.example.com", phone: "+62 31 555-0204", address: "Kawasan Industri PIER Blok C-11, Pasuruan" },
  { code: "CUST-005", name: "PT Elektronik Prima Indonesia", contactName: "Daniel Wijaya", email: "scm@elektronikprima.example.com", phone: "+62 21 555-0205", address: "Kawasan Industri Ejip Plot 4B, Cikarang" },
  { code: "CUST-006", name: "CV Toko Bangunan Sentosa", contactName: "Haji Slamet", email: "order@tbsentosa.example.com", phone: "+62 24 555-0206", address: "Jl. Majapahit No. 120, Semarang" },
  { code: "CUST-007", name: "PT Logistik Cepat Express", contactName: "Intan Permata", email: "ops@logistikcepat.example.com", phone: "+62 21 555-0207", address: "Jl. Raya Cakung Cilincing KM 3, Jakarta Timur" },
  { code: "CUST-008", name: "PT Farmasi Sehat Bersama", contactName: "Dr. Arif Wibowo", email: "gudang@farmasisehat.example.com", phone: "+62 21 555-0208", address: "Kawasan Industri Jababeka I Blok K-02, Cikarang" },
  { code: "CUST-009", name: "CV Bengkel & Maintenance Teknik", contactName: "Surya Saputra", email: "purchasing@bengkelteknik.example.com", phone: "+62 31 555-0209", address: "Jl. Rungkut Industri III No. 28, Surabaya" },
  { code: "CUST-010", name: "PT Tekstil Garmen Nusantara", contactName: "Melati Anggraini", email: "supply@tekstilnusantara.example.com", phone: "+62 22 555-0210", address: "Jl. Raya Dayeuhkolot KM 8, Bandung" },
  { code: "CUST-011", name: "PT Perkebunan Agro Lestari", contactName: "Irfan Hakim", email: "logistik@agrolestari.example.com", phone: "+62 61 555-0211", address: "Jl. Sisingamangaraja No. 201, Medan" },
  { code: "CUST-012", name: "CV Sinar Hardware & Tools", contactName: "Joko Prasetyo", email: "order@sinarhardware.example.com", phone: "+62 274 555-0212", address: "Jl. Magelang KM 6, Yogyakarta" },
  { code: "CUST-013", name: "PT Energi & Pertambangan Timur", contactName: "Reza Mahendra", email: "scm@energitimur.example.com", phone: "+62 542 555-0213", address: "Jl. Jenderal Sudirman No. 40, Balikpapan" },
  { code: "CUST-014", name: "PT Kemas & Kargo Pelabuhan", contactName: "Nugroho Adi", email: "ops@kemaskargo.example.com", phone: "+62 21 555-0214", address: "Jl. Yos Sudarso No. 89, Tanjung Priok" },
  { code: "CUST-015", name: "CV Mega Grosir Sulawesi", contactName: "Aisyah Rahman", email: "purchasing@megagrosir.example.com", phone: "+62 411 555-0215", address: "Jl. Ir. Sutami No. 15, Makassar" },
  { code: "CUST-016", name: "PT Furnitur Ekspor Bali", contactName: "Putu Mahendra", email: "warehouse@furniturbali.example.com", phone: "+62 361 555-0216", address: "Jl. Bypass Ngurah Rai No. 112, Denpasar" },
];

async function seedWarehouseLocations(
  prisma: PrismaClient,
  warehouseId: string,
  locations: readonly LocationSeed[],
) {
  const locationIdByCode = new Map<string, string>();

  for (const loc of locations) {
    let parentId: string | null = null;
    if (loc.parentCode) {
      const resolved = locationIdByCode.get(loc.parentCode);
      if (!resolved) {
        throw new Error(
          `Unknown parentCode "${loc.parentCode}" for location "${loc.code}"`,
        );
      }
      parentId = resolved;
    }

    const record = await prisma.location.upsert({
      where: {
        warehouseId_code: {
          warehouseId,
          code: loc.code,
        },
      },
      create: {
        warehouseId,
        parentId,
        code: loc.code,
        name: loc.name,
        level: loc.level,
        type: loc.type,
        isActive: true,
      },
      update: {},
    });
    locationIdByCode.set(record.code, record.id);
  }
}

export async function seedMasterData(
  prisma: PrismaClient,
  defaultWarehouseId: string,
) {
  // Secondary branch warehouse for multi-warehouse testing
  const branchWarehouse = await prisma.warehouse.upsert({
    where: { code: "WH02" },
    create: {
      code: "WH02",
      name: "Gudang Cabang Surabaya",
      address: "Kawasan Industri SIER, Surabaya",
      timezone: "Asia/Jakarta",
      isActive: true,
    },
    update: {},
  });

  // 1. Locations (covering all 6 storing types + full hierarchy)
  await seedWarehouseLocations(prisma, defaultWarehouseId, WH01_LOCATIONS);
  await seedWarehouseLocations(prisma, branchWarehouse.id, WH02_LOCATIONS);

  // 2. Product categories
  const categoryIdByCode = new Map<string, string>();
  for (const cat of CATEGORIES) {
    const record = await prisma.productCategory.upsert({
      where: { code: cat.code },
      create: {
        code: cat.code,
        name: cat.name,
        description: cat.description,
        isActive: true,
      },
      update: {},
    });
    categoryIdByCode.set(record.code, record.id);
  }

  // 3. Products, UoM conversions & barcodes
  for (const prod of PRODUCTS) {
    const categoryId = categoryIdByCode.get(prod.categoryCode) ?? null;
    const record = await prisma.product.upsert({
      where: { sku: prod.sku },
      create: {
        sku: prod.sku,
        name: prod.name,
        description: prod.description,
        categoryId,
        baseUom: prod.baseUom,
        minStock: prod.minStock,
        isActive: true,
      },
      update: {},
    });

    for (const uom of prod.uoms ?? []) {
      await prisma.productUomConversion.upsert({
        where: {
          productId_uomCode: {
            productId: record.id,
            uomCode: uom.uomCode,
          },
        },
        create: {
          productId: record.id,
          uomCode: uom.uomCode,
          conversionFactor: uom.conversionFactor,
        },
        update: {},
      });
    }

    for (const bc of prod.barcodes) {
      await prisma.productBarcode.upsert({
        where: { code: bc.code },
        create: {
          productId: record.id,
          code: bc.code,
          barcodeType: bc.barcodeType,
          uomCode: bc.uomCode,
          isPrimary: bc.isPrimary,
        },
        update: {},
      });
    }
  }

  // 4. Suppliers
  for (const sup of SUPPLIERS) {
    await prisma.supplier.upsert({
      where: { code: sup.code },
      create: {
        code: sup.code,
        name: sup.name,
        contactName: sup.contactName,
        email: sup.email,
        phone: sup.phone,
        address: sup.address,
        isActive: true,
      },
      update: {},
    });
  }

  // 5. Customers
  for (const cust of CUSTOMERS) {
    await prisma.customer.upsert({
      where: { code: cust.code },
      create: {
        code: cust.code,
        name: cust.name,
        contactName: cust.contactName,
        email: cust.email,
        phone: cust.phone,
        address: cust.address,
        isActive: true,
      },
      update: {},
    });
  }

  console.log(
    `Seeded master data: ${WH01_LOCATIONS.length + WH02_LOCATIONS.length} locations (across WH01 & WH02), ${CATEGORIES.length} categories, ${PRODUCTS.length} products, ${SUPPLIERS.length} suppliers, and ${CUSTOMERS.length} customers.`,
  );
}
