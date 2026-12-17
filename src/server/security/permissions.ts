export const ROLE_CODES = [
  "SYSTEM_ADMIN",
  "WAREHOUSE_MANAGER",
  "WAREHOUSE_ADMIN",
  "RECEIVING_STAFF",
  "WAREHOUSE_OPERATOR",
  "CHECKER_PACKER",
  "INVENTORY_CONTROLLER",
  "DISPATCH_OFFICER",
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

export interface PermissionDefinition {
  key: string;
  resource: string;
  action: string;
  description: string;
}

export const PERMISSION_CATALOG = [
  // Dashboard & reporting
  { key: "dashboard:read", resource: "dashboard", action: "read", description: "Mengakses dashboard operasional" },
  { key: "report:read", resource: "report", action: "read", description: "Melihat laporan operasional sesuai gudang" },

  // Identity, roles & audit
  { key: "employee:read", resource: "employee", action: "read", description: "Melihat daftar akun karyawan" },
  { key: "employee:create", resource: "employee", action: "create", description: "Membuat akun karyawan baru" },
  { key: "employee:update", resource: "employee", action: "update", description: "Mengubah data, peran, dan gudang karyawan" },
  { key: "employee:deactivate", resource: "employee", action: "deactivate", description: "Menonaktifkan akun karyawan" },
  { key: "role:read", resource: "role", action: "read", description: "Melihat peran dan izin" },
  { key: "role:manage", resource: "role", action: "manage", description: "Mengelola peran dan izin" },
  { key: "session:revoke", resource: "session", action: "revoke", description: "Mencabut sesi aktif karyawan" },
  { key: "account:recover", resource: "account", action: "recover", description: "Melakukan pemulihan akun berbantuan admin" },
  { key: "audit_log:read", resource: "audit_log", action: "read", description: "Melihat log audit sistem" },

  // Master data & warehouses
  { key: "warehouse:read", resource: "warehouse", action: "read", description: "Melihat data gudang dan lokasi" },
  { key: "warehouse:manage", resource: "warehouse", action: "manage", description: "Mengelola data gudang" },
  { key: "location:manage", resource: "location", action: "manage", description: "Mengelola zona, lorong, rak, dan bin lokasi gudang" },
  { key: "master_data:read", resource: "master_data", action: "read", description: "Melihat katalog produk dan kategori" },
  { key: "master_data:manage", resource: "master_data", action: "manage", description: "Mengelola produk, barcode, satuan, pemasok, dan pelanggan" },
  { key: "partner:read", resource: "partner", action: "read", description: "Melihat daftar pemasok dan pelanggan" },

  // Barcode & documents
  { key: "barcode:scan", resource: "barcode", action: "scan", description: "Memindai barcode dalam alur kerja" },
  { key: "document:print", resource: "document", action: "print", description: "Mencetak dokumen dan label gudang" },

  // Inbound
  { key: "po:read", resource: "po", action: "read", description: "Melihat Purchase Order" },
  { key: "po:manage", resource: "po", action: "manage", description: "Membuat dan mengubah Purchase Order" },
  { key: "po:approve", resource: "po", action: "approve", description: "Menyetujui Purchase Order" },
  { key: "inbound_delivery:manage", resource: "inbound_delivery", action: "manage", description: "Mendaftarkan kedatangan barang masuk" },
  { key: "receiving:execute", resource: "receiving", action: "execute", description: "Melakukan penerimaan fisik dan pemindaian barang masuk" },
  { key: "grn:confirm", resource: "grn", action: "confirm", description: "Mengonfirmasi GRN dan memposting stok penerimaan" },
  { key: "grn:reverse", resource: "grn", action: "reverse", description: "Membalikkan (reversal) GRN terkonfirmasi yang belum dipindahkan" },
  { key: "putaway:execute", resource: "putaway", action: "execute", description: "Melaksanakan tugas putaway ke lokasi penyimpanan" },

  // Outbound
  { key: "so:read", resource: "so", action: "read", description: "Melihat Sales Order" },
  { key: "so:manage", resource: "so", action: "manage", description: "Membuat dan mengubah Sales Order" },
  { key: "so:approve", resource: "so", action: "approve", description: "Menyetujui Sales Order" },
  { key: "do:manage", resource: "do", action: "manage", description: "Membuat Delivery Order dan Picking List" },
  { key: "picking:execute", resource: "picking", action: "execute", description: "Melaksanakan picking barang" },
  { key: "checking:verify", resource: "checking", action: "verify", description: "Memverifikasi hasil picking" },
  { key: "packing:execute", resource: "packing", action: "execute", description: "Mengemas barang dan mencatat dimensi/berat paket" },
  { key: "dispatch:post", resource: "dispatch", action: "post", description: "Memposting pengiriman, mencetak Surat Jalan, dan mencatat POD" },

  // Inventory control & exceptions (no direct balance-edit permission exists by design)
  { key: "inventory:read", resource: "inventory", action: "read", description: "Melihat saldo dan riwayat pergerakan stok" },
  { key: "discrepancy:create", resource: "discrepancy", action: "create", description: "Melaporkan selisih, kerusakan, atau kelebihan barang" },
  { key: "discrepancy:investigate", resource: "discrepancy", action: "investigate", description: "Menyelidiki selisih stok" },
  { key: "discrepancy:approve", resource: "discrepancy", action: "approve", description: "Menyetujui penyelesaian selisih" },
  { key: "stock_count:execute", resource: "stock_count", action: "execute", description: "Melaksanakan stock opname, cycle count, dan recount" },
  { key: "stock_count:approve", resource: "stock_count", action: "approve", description: "Menyetujui hasil stock opname" },
  { key: "inventory.adjustment:create", resource: "inventory.adjustment", action: "create", description: "Mengajukan permintaan penyesuaian stok" },
  { key: "inventory.adjustment:approve", resource: "inventory.adjustment", action: "approve", description: "Menyetujui penyesuaian stok (bukan pengaju sendiri)" },
  { key: "transfer:execute", resource: "transfer", action: "execute", description: "Melaksanakan pemindahan stok antar lokasi" },
  { key: "return:receive", resource: "return", action: "receive", description: "Mencatat penerimaan fisik retur barang di dock" },
  { key: "return:manage", resource: "return", action: "manage", description: "Mencatat, memeriksa, dan mengelola retur barang" },
  { key: "return:approve", resource: "return", action: "approve", description: "Menyetujui penyelesaian retur pemusnahan atau retur ke pemasok" },
] as const satisfies readonly PermissionDefinition[];

export type PermissionKey = (typeof PERMISSION_CATALOG)[number]["key"];

export interface RoleSeedDefinition {
  code: RoleCode;
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
}

export const INITIAL_ROLES: readonly RoleSeedDefinition[] = [
  {
    code: "SYSTEM_ADMIN",
    name: "System Administrator",
    description:
      "Mengelola akun karyawan, peran, izin, konfigurasi gudang, master data, dan log audit. Tidak dapat mengubah transaksi stok historis.",
    permissions: [
      "dashboard:read",
      "employee:read",
      "employee:create",
      "employee:update",
      "employee:deactivate",
      "role:read",
      "role:manage",
      "session:revoke",
      "account:recover",
      "audit_log:read",
      "warehouse:read",
      "warehouse:manage",
      "location:manage",
      "master_data:read",
      "master_data:manage",
      "partner:read",
    ],
  },
  {
    code: "WAREHOUSE_MANAGER",
    name: "Warehouse Manager",
    description:
      "Memantau operasional, mengelola lokasi gudang, menyetujui penyesuaian, selisih, pembalikan GRN, dan retur sensitif, serta meninjau laporan.",
    permissions: [
      "dashboard:read",
      "report:read",
      "warehouse:read",
      "location:manage",
      "master_data:read",
      "partner:read",
      "inventory:read",
      "po:read",
      "po:approve",
      "grn:reverse",
      "so:read",
      "so:approve",
      "discrepancy:investigate",
      "discrepancy:approve",
      "stock_count:approve",
      "inventory.adjustment:approve",
      "return:approve",
      "document:print",
    ],
  },
  {
    code: "WAREHOUSE_ADMIN",
    name: "Warehouse Admin",
    description:
      "Mengelola pemasok, pelanggan, produk, PO, SO, registrasi barang masuk, laporan operasional, dan dokumen operasional.",
    permissions: [
      "dashboard:read",
      "report:read",
      "warehouse:read",
      "master_data:read",
      "master_data:manage",
      "partner:read",
      "inventory:read",
      "po:read",
      "po:manage",
      "inbound_delivery:manage",
      "so:read",
      "so:manage",
      "do:manage",
      "return:receive",
      "return:manage",
      "document:print",
    ],
  },
  {
    code: "RECEIVING_STAFF",
    name: "Receiving Staff",
    description:
      "Menerima dan memindai barang masuk serta retur fisik di dock, memverifikasi jumlah, mencatat selisih/kerusakan, dan mengonfirmasi GRN.",
    permissions: [
      "dashboard:read",
      "warehouse:read",
      "master_data:read",
      "barcode:scan",
      "receiving:execute",
      "discrepancy:create",
      "grn:confirm",
      "return:receive",
      "document:print",
    ],
  },
  {
    code: "WAREHOUSE_OPERATOR",
    name: "Warehouse Operator",
    description:
      "Melaksanakan putaway, pemindahan internal, picking, dan pemindaian lokasi/produk.",
    permissions: [
      "dashboard:read",
      "warehouse:read",
      "master_data:read",
      "inventory:read",
      "barcode:scan",
      "putaway:execute",
      "picking:execute",
      "transfer:execute",
    ],
  },
  {
    code: "CHECKER_PACKER",
    name: "Checker / Packer",
    description:
      "Memverifikasi barang hasil picking, mengemas paket, serta mencatat dimensi dan berat.",
    permissions: [
      "dashboard:read",
      "warehouse:read",
      "master_data:read",
      "barcode:scan",
      "checking:verify",
      "packing:execute",
      "document:print",
    ],
  },
  {
    code: "INVENTORY_CONTROLLER",
    name: "Inventory Controller",
    description:
      "Melaksanakan stock opname dan cycle count, menyelidiki selisih, serta mengajukan penyesuaian stok.",
    permissions: [
      "dashboard:read",
      "report:read",
      "warehouse:read",
      "master_data:read",
      "partner:read",
      "inventory:read",
      "barcode:scan",
      "stock_count:execute",
      "discrepancy:create",
      "discrepancy:investigate",
      "inventory.adjustment:create",
      "return:receive",
      "return:manage",
      "document:print",
    ],
  },
  {
    code: "DISPATCH_OFFICER",
    name: "Dispatch Officer",
    description:
      "Mengelola pengiriman dan pemuatan, memverifikasi paket, mencetak Surat Jalan, dan mencatat POD.",
    permissions: [
      "dashboard:read",
      "warehouse:read",
      "master_data:read",
      "barcode:scan",
      "dispatch:post",
      "document:print",
    ],
  },
] as const;
