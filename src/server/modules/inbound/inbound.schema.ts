import { z } from "zod";

export const PO_STATUS_VALUES = [
  "DRAFT",
  "APPROVED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
] as const;

export type PurchaseOrderStatusValue = (typeof PO_STATUS_VALUES)[number];

export const DELIVERY_STATUS_VALUES = [
  "SCHEDULED",
  "ARRIVED",
  "RECEIVING",
  "COMPLETED",
  "CANCELLED",
] as const;

export type InboundDeliveryStatusValue = (typeof DELIVERY_STATUS_VALUES)[number];

export const poStatusSchema = z.enum(PO_STATUS_VALUES);
export const deliveryStatusSchema = z.enum(DELIVERY_STATUS_VALUES);

const idSchema = z.string().trim().min(1).max(64);

const optionalDateStringSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => {
    if (!v) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? "INVALID" : d;
  })
  .refine((v) => v !== "INVALID", "Format tanggal tidak valid.") as unknown as z.ZodType<Date | null>;

export const poItemInputSchema = z.object({
  productId: idSchema,
  uomCode: z
    .string()
    .trim()
    .min(1, "Satuan (UoM) wajib diisi.")
    .max(20)
    .transform((v) => v.toUpperCase()),
  orderedQty: z
    .number()
    .finite("Jumlah pesanan harus berupa angka valid.")
    .positive("Jumlah pesanan harus lebih besar dari nol.")
    .max(999_999_999, "Jumlah pesanan terlalu besar."),
  unitPrice: z
    .number()
    .finite("Harga satuan tidak valid.")
    .nonnegative("Harga satuan tidak boleh negatif.")
    .max(999_999_999_999.99, "Harga satuan terlalu besar.")
    .optional()
    .nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export type PoItemInput = z.infer<typeof poItemInputSchema>;

export const createPurchaseOrderSchema = z.object({
  warehouseId: idSchema,
  supplierId: idSchema,
  expectedDate: optionalDateStringSchema.optional(),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(poItemInputSchema)
    .min(1, "Purchase Order minimal harus memiliki 1 baris produk.")
    .max(200, "Maksimal 200 baris produk per Purchase Order."),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const updatePurchaseOrderSchema = z.object({
  supplierId: idSchema.optional(),
  expectedDate: optionalDateStringSchema.optional(),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(poItemInputSchema)
    .min(1, "Purchase Order minimal harus memiliki 1 baris produk.")
    .max(200, "Maksimal 200 baris produk per Purchase Order.")
    .optional(),
});

export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

export const listPurchaseOrdersQuerySchema = z.object({
  warehouseId: z.string().trim().optional(),
  supplierId: z.string().trim().optional(),
  status: poStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersQuerySchema>;

export const createInboundDeliverySchema = z.object({
  purchaseOrderId: idSchema,
  supplierDeliveryNote: z.string().trim().max(100).optional().nullable(),
  carrierName: z.string().trim().max(120).optional().nullable(),
  vehicleNumber: z.string().trim().max(40).optional().nullable(),
  status: z.enum(["SCHEDULED", "ARRIVED"]).default("SCHEDULED"),
  arrivedAt: optionalDateStringSchema.optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type CreateInboundDeliveryInput = z.infer<
  typeof createInboundDeliverySchema
>;

export const updateInboundDeliverySchema = z.object({
  supplierDeliveryNote: z.string().trim().max(100).optional().nullable(),
  carrierName: z.string().trim().max(120).optional().nullable(),
  vehicleNumber: z.string().trim().max(40).optional().nullable(),
  status: z.enum(["SCHEDULED", "ARRIVED", "CANCELLED"]).optional(),
  arrivedAt: optionalDateStringSchema.optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type UpdateInboundDeliveryInput = z.infer<
  typeof updateInboundDeliverySchema
>;

export const listInboundDeliveriesQuerySchema = z.object({
  warehouseId: z.string().trim().optional(),
  purchaseOrderId: z.string().trim().optional(),
  status: deliveryStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListInboundDeliveriesQuery = z.infer<
  typeof listInboundDeliveriesQuerySchema
>;
