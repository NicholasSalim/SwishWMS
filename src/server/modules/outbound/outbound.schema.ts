import { z } from "zod";

export const SO_STATUS_VALUES = [
  "DRAFT",
  "APPROVED",
  "PARTIALLY_FULFILLED",
  "FULFILLED",
  "CANCELLED",
] as const;

export const salesOrderStatusSchema = z.enum(SO_STATUS_VALUES);

export type SalesOrderStatusValue = z.infer<typeof salesOrderStatusSchema>;

export const soItemInputSchema = z.object({
  productId: z.string().trim().min(1, "Produk wajib dipilih.").max(64),
  uomCode: z.string().trim().min(1, "Satuan wajib diisi.").max(16),
  orderedQty: z
    .number()
    .finite("Jumlah pesanan tidak valid.")
    .positive("Jumlah pesanan harus lebih dari 0.")
    .max(999_999_999, "Jumlah pesanan terlalu besar."),
  unitPrice: z
    .number()
    .finite("Harga satuan tidak valid.")
    .min(0, "Harga satuan tidak boleh negatif.")
    .max(999_999_999_999.99, "Harga satuan terlalu besar.")
    .nullable()
    .optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export type SoItemInput = z.infer<typeof soItemInputSchema>;

export const createSalesOrderSchema = z.object({
  warehouseId: z.string().trim().min(1, "Gudang wajib dipilih.").max(64),
  customerId: z.string().trim().min(1, "Pelanggan wajib dipilih.").max(64),
  expectedDate: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || !Number.isNaN(Date.parse(v)),
      "Tanggal target pengiriman tidak valid.",
    )
    .nullable()
    .optional(),
  customerPoRef: z.string().trim().max(64).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(soItemInputSchema)
    .min(1, "Sales Order minimal memiliki 1 baris produk.")
    .max(200, "Sales Order maksimal memiliki 200 baris produk."),
});

export type CreateSalesOrderInput = z.infer<typeof createSalesOrderSchema>;

export const updateSalesOrderSchema = z.object({
  customerId: z.string().trim().min(1).max(64).optional(),
  expectedDate: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || !Number.isNaN(Date.parse(v)),
      "Tanggal target pengiriman tidak valid.",
    )
    .nullable()
    .optional(),
  customerPoRef: z.string().trim().max(64).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(soItemInputSchema)
    .min(1, "Sales Order minimal memiliki 1 baris produk.")
    .max(200, "Sales Order maksimal memiliki 200 baris produk.")
    .optional(),
});

export type UpdateSalesOrderInput = z.infer<typeof updateSalesOrderSchema>;

export const approveSalesOrderSchema = z.object({
  allowPartial: z.boolean().optional().default(false),
});

export type ApproveSalesOrderInput = z.infer<typeof approveSalesOrderSchema>;

export const listSalesOrdersQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  customerId: z.string().trim().min(1).max(64).optional(),
  status: salesOrderStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListSalesOrdersQuery = z.infer<typeof listSalesOrdersQuerySchema>;

export const DO_STATUS_VALUES = [
  "OPEN",
  "PICKING",
  "PICKED",
  "CHECKING",
  "PACKED",
  "DISPATCHED",
  "DELIVERED",
  "CANCELLED",
] as const;

export const deliveryOrderStatusSchema = z.enum(DO_STATUS_VALUES);
export type DeliveryOrderStatusValue = z.infer<typeof deliveryOrderStatusSchema>;

export const PICKING_STATUS_VALUES = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
] as const;

export const pickingTaskStatusSchema = z.enum(PICKING_STATUS_VALUES);
export type PickingTaskStatusValue = z.infer<typeof pickingTaskStatusSchema>;

export const SHIPMENT_STATUS_VALUES = [
  "STAGED",
  "DISPATCHED",
  "DELIVERED",
  "PARTIALLY_DELIVERED",
  "FAILED",
  "CANCELLED",
] as const;

export const shipmentStatusSchema = z.enum(SHIPMENT_STATUS_VALUES);
export type ShipmentStatusValue = z.infer<typeof shipmentStatusSchema>;

export const POD_STATUS_VALUES = [
  "DELIVERED",
  "PARTIALLY_DELIVERED",
  "FAILED",
] as const;

export const podStatusSchema = z.enum(POD_STATUS_VALUES);
export type PodStatusValue = z.infer<typeof podStatusSchema>;

export const createDeliveryOrderSchema = z.object({
  salesOrderId: z.string().trim().min(1, "Sales Order wajib dipilih.").max(64),
  stagingLocationId: z
    .string()
    .trim()
    .min(1, "Lokasi staging wajib dipilih.")
    .max(64),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(
      z.object({
        salesOrderItemId: z.string().trim().min(1).max(64),
        requestedBaseQty: z
          .number()
          .finite("Jumlah pengiriman tidak valid.")
          .positive("Jumlah pengiriman harus lebih dari 0."),
      }),
    )
    .min(1, "Delivery Order minimal memiliki 1 baris produk.")
    .max(200),
});

export type CreateDeliveryOrderInput = z.infer<typeof createDeliveryOrderSchema>;

export const listDeliveryOrdersQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  salesOrderId: z.string().trim().min(1).max(64).optional(),
  status: deliveryOrderStatusSchema.optional(),
  queue: z.enum(["packing"]).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListDeliveryOrdersQuery = z.infer<typeof listDeliveryOrdersQuerySchema>;

export const listPickingTasksQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  deliveryOrderId: z.string().trim().min(1).max(64).optional(),
  status: pickingTaskStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListPickingTasksQuery = z.infer<typeof listPickingTasksQuerySchema>;

export const confirmPickingTaskSchema = z.object({
  pickedQty: z
    .number()
    .finite("Jumlah picking tidak valid.")
    .positive("Jumlah picking harus lebih dari 0."),
  scannedLocationCode: z
    .string()
    .trim()
    .min(1, "Kode lokasi sumber wajib diverifikasi (pindai atau input manual).")
    .max(128),
  scannedProductId: z
    .string()
    .trim()
    .min(1, "Produk wajib diverifikasi (pindai atau konfirmasi manual).")
    .max(64),
  notes: z.string().trim().max(500).nullable().optional(),
});

export type ConfirmPickingTaskInput = z.infer<typeof confirmPickingTaskSchema>;

export const verifyCheckingSchema = z.object({
  items: z
    .array(
      z.object({
        deliveryOrderItemId: z.string().trim().min(1).max(64),
        checkedBaseQty: z
          .number()
          .finite("Jumlah verifikasi tidak valid.")
          .min(0, "Jumlah verifikasi tidak boleh negatif."),
      }),
    )
    .min(1, "Minimal 1 baris produk untuk diverifikasi."),
});

export type VerifyCheckingInput = z.infer<typeof verifyCheckingSchema>;

export const createPackageSchema = z.object({
  weightKg: z
    .number()
    .finite("Berat paket tidak valid.")
    .positive("Berat paket (kg) harus lebih dari 0."),
  lengthCm: z.number().finite().positive().nullable().optional(),
  widthCm: z.number().finite().positive().nullable().optional(),
  heightCm: z.number().finite().positive().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        deliveryOrderItemId: z.string().trim().min(1).max(64),
        qtyBase: z
          .number()
          .finite("Jumlah kemas tidak valid.")
          .positive("Jumlah kemas harus lebih dari 0."),
      }),
    )
    .min(1, "Paket minimal berisi 1 baris produk."),
});

export type CreatePackageInput = z.infer<typeof createPackageSchema>;

export const createShipmentSchema = z.object({
  deliveryOrderId: z
    .string()
    .trim()
    .min(1, "Delivery Order wajib dipilih.")
    .max(64),
  dispatchLocationId: z.string().trim().min(1).max(64).nullable().optional(),
  carrierName: z.string().trim().max(120).nullable().optional(),
  vehicleNumber: z.string().trim().max(40).nullable().optional(),
  driverName: z.string().trim().max(120).nullable().optional(),
  driverPhone: z.string().trim().max(40).nullable().optional(),
  trackingNumber: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export type CreateShipmentInput = z.infer<typeof createShipmentSchema>;

export const listShipmentsQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  status: shipmentStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListShipmentsQuery = z.infer<typeof listShipmentsQuerySchema>;

export const verifyPackageSchema = z.object({
  packageCode: z.string().trim().min(1, "Kode paket wajib diisi.").max(128),
});

export type VerifyPackageInput = z.infer<typeof verifyPackageSchema>;

export const recordPodSchema = z.object({
  status: podStatusSchema.default("DELIVERED"),
  recipientName: z
    .string()
    .trim()
    .min(2, "Nama penerima wajib diisi.")
    .max(120),
  recipientTitle: z.string().trim().max(120).nullable().optional(),
  receivedAt: z
    .string()
    .trim()
    .refine(
      (v) => !Number.isNaN(Date.parse(v)),
      "Waktu penerimaan tidak valid.",
    ),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export type RecordPodInput = z.infer<typeof recordPodSchema>;
