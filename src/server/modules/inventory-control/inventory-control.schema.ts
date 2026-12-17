import { z } from "zod";
import { stockStatusSchema } from "@/server/modules/inventory/inventory.schema";

export const ADJUSTMENT_STATUS_VALUES = [
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "POSTED",
] as const;
export const adjustmentStatusSchema = z.enum(ADJUSTMENT_STATUS_VALUES);
export type AdjustmentStatusValue = z.infer<typeof adjustmentStatusSchema>;

export const STOCK_COUNT_TYPE_VALUES = ["FULL_OPNAME", "CYCLE_COUNT"] as const;
export const stockCountTypeSchema = z.enum(STOCK_COUNT_TYPE_VALUES);
export type StockCountTypeValue = z.infer<typeof stockCountTypeSchema>;

export const STOCK_COUNT_STATUS_VALUES = [
  "DRAFT",
  "IN_PROGRESS",
  "PENDING_REVIEW",
  "COMPLETED",
  "CANCELLED",
] as const;
export const stockCountStatusSchema = z.enum(STOCK_COUNT_STATUS_VALUES);
export type StockCountStatusValue = z.infer<typeof stockCountStatusSchema>;

export const TRANSFER_SCOPE_VALUES = [
  "INTERNAL_BIN",
  "INTER_WAREHOUSE",
] as const;
export const transferScopeSchema = z.enum(TRANSFER_SCOPE_VALUES);
export type TransferScopeValue = z.infer<typeof transferScopeSchema>;

export const TRANSFER_STATUS_VALUES = [
  "DRAFT",
  "IN_TRANSIT",
  "COMPLETED",
  "CANCELLED",
] as const;
export const transferStatusSchema = z.enum(TRANSFER_STATUS_VALUES);
export type TransferStatusValue = z.infer<typeof transferStatusSchema>;

export const RETURN_TYPE_VALUES = [
  "CUSTOMER_RETURN",
  "SUPPLIER_RETURN",
] as const;
export const returnTypeSchema = z.enum(RETURN_TYPE_VALUES);
export type ReturnTypeValue = z.infer<typeof returnTypeSchema>;

export const RETURN_STATUS_VALUES = [
  "REGISTERED",
  "INSPECTED",
  "COMPLETED",
  "CANCELLED",
] as const;
export const returnStatusSchema = z.enum(RETURN_STATUS_VALUES);
export type ReturnStatusValue = z.infer<typeof returnStatusSchema>;

export const RETURN_DISPOSITION_VALUES = [
  "RESTOCK_AVAILABLE",
  "QUARANTINE",
  "DAMAGED",
  "SUPPLIER_RETURN",
  "DISPOSAL",
] as const;
export const returnDispositionSchema = z.enum(RETURN_DISPOSITION_VALUES);
export type ReturnDispositionValue = z.infer<typeof returnDispositionSchema>;

// --- Adjustments ---
export const createAdjustmentSchema = z.object({
  warehouseId: z.string().trim().min(1, "Gudang wajib dipilih.").max(64),
  reason: z.string().trim().min(3, "Alasan penyesuaian wajib diisi.").max(500),
  submitImmediately: z.boolean().optional().default(true),
  items: z
    .array(
      z.object({
        locationId: z.string().trim().min(1).max(64),
        productId: z.string().trim().min(1).max(64),
        stockStatus: stockStatusSchema.default("AVAILABLE"),
        actualQty: z
          .number()
          .finite("Jumlah aktual tidak valid.")
          .min(0, "Jumlah aktual tidak boleh negatif."),
        note: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .min(1, "Penyesuaian minimal memiliki 1 baris produk.")
    .max(200),
});
export type CreateAdjustmentInput = z.infer<typeof createAdjustmentSchema>;

export const rejectAdjustmentSchema = z.object({
  rejectionReason: z
    .string()
    .trim()
    .min(3, "Alasan penolakan wajib diisi.")
    .max(500),
});
export type RejectAdjustmentInput = z.infer<typeof rejectAdjustmentSchema>;

export const listAdjustmentsQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  status: adjustmentStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListAdjustmentsQuery = z.infer<typeof listAdjustmentsQuerySchema>;

// --- Stock Opname / Cycle Counting ---
export const createStockCountSchema = z.object({
  warehouseId: z.string().trim().min(1, "Gudang wajib dipilih.").max(64),
  type: stockCountTypeSchema.default("CYCLE_COUNT"),
  isBlind: z.boolean().default(true),
  notes: z.string().trim().max(1000).nullable().optional(),
  locationIds: z.array(z.string().trim().min(1).max(64)).max(200).optional(),
  productIds: z.array(z.string().trim().min(1).max(64)).max(200).optional(),
});
export type CreateStockCountInput = z.infer<typeof createStockCountSchema>;

export const recordStockCountItemsSchema = z.object({
  items: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(64),
        countedQty: z
          .number()
          .finite("Jumlah hitungan tidak valid.")
          .min(0, "Jumlah hitungan tidak boleh negatif."),
        investigationNote: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .min(1, "Minimal 1 baris hitungan."),
});
export type RecordStockCountItemsInput = z.infer<
  typeof recordStockCountItemsSchema
>;

export const requestRecountSchema = z.object({
  itemIds: z
    .array(z.string().trim().min(1).max(64))
    .min(1, "Pilih minimal 1 baris untuk hitung ulang."),
  note: z.string().trim().max(500).nullable().optional(),
});
export type RequestRecountInput = z.infer<typeof requestRecountSchema>;

export const recordRecountSchema = z.object({
  items: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(64),
        recountQty: z
          .number()
          .finite("Jumlah hitung ulang tidak valid.")
          .min(0, "Jumlah hitung ulang tidak boleh negatif."),
        investigationNote: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .min(1, "Minimal 1 baris hitung ulang."),
});
export type RecordRecountInput = z.infer<typeof recordRecountSchema>;

export const listStockCountsQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  type: stockCountTypeSchema.optional(),
  status: stockCountStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListStockCountsQuery = z.infer<typeof listStockCountsQuerySchema>;

// --- Internal Transfers & Status Dispositions ---
export const TRANSFERABLE_STOCK_STATUS_VALUES = [
  "AVAILABLE",
  "QUARANTINE",
  "DAMAGED",
] as const;
export const transferableStockStatusSchema = z.enum(
  TRANSFERABLE_STOCK_STATUS_VALUES,
);

export const createTransferSchema = z.object({
  warehouseId: z.string().trim().min(1, "Gudang wajib dipilih.").max(64),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(64),
        fromLocationId: z.string().trim().min(1).max(64),
        toLocationId: z.string().trim().min(1).max(64),
        fromStatus: transferableStockStatusSchema.default("AVAILABLE"),
        toStatus: transferableStockStatusSchema.default("AVAILABLE"),
        qtyBase: z
          .number()
          .finite("Jumlah transfer tidak valid.")
          .positive("Jumlah transfer harus lebih dari 0."),
        notes: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .min(1, "Transfer minimal memiliki 1 baris produk.")
    .max(200),
});
export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const listTransfersQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  status: transferStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListTransfersQuery = z.infer<typeof listTransfersQuerySchema>;

// --- Returns & Inspection Dispositions ---
export const createReturnSchema = z.object({
  warehouseId: z.string().trim().min(1, "Gudang wajib dipilih.").max(64),
  type: returnTypeSchema.default("CUSTOMER_RETURN"),
  receivingLocationId: z
    .string()
    .trim()
    .min(1, "Lokasi penerimaan retur wajib dipilih.")
    .max(64),
  salesOrderId: z.string().trim().min(1).max(64).nullable().optional(),
  shipmentId: z.string().trim().min(1).max(64).nullable().optional(),
  customerId: z.string().trim().min(1).max(64).nullable().optional(),
  supplierId: z.string().trim().min(1).max(64).nullable().optional(),
  reason: z.string().trim().min(3, "Alasan retur wajib diisi.").max(500),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(64),
        returnedBaseQty: z
          .number()
          .finite("Jumlah retur tidak valid.")
          .positive("Jumlah retur harus lebih dari 0."),
      }),
    )
    .min(1, "Retur minimal memiliki 1 baris produk.")
    .max(200),
});
export type CreateReturnInput = z.infer<typeof createReturnSchema>;

export const inspectReturnSchema = z.object({
  items: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(64),
        disposition: returnDispositionSchema,
        targetLocationId: z.string().trim().min(1).max(64).nullable().optional(),
        inspectionNote: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .min(1, "Minimal 1 baris inspeksi."),
});
export type InspectReturnInput = z.infer<typeof inspectReturnSchema>;

export const listReturnsQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  type: returnTypeSchema.optional(),
  status: returnStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListReturnsQuery = z.infer<typeof listReturnsQuerySchema>;
