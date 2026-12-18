import { z } from "zod";

export const RECEIVING_STATUS_VALUES = [
  "IN_PROGRESS",
  "CONFIRMED",
  "CANCELLED",
] as const;

export type ReceivingStatusValue = (typeof RECEIVING_STATUS_VALUES)[number];

export const DISCREPANCY_TYPE_VALUES = [
  "SHORTAGE",
  "EXCESS",
  "DAMAGED",
  "WRONG_ITEM",
] as const;

export type DiscrepancyTypeValue = (typeof DISCREPANCY_TYPE_VALUES)[number];

export const DISCREPANCY_STATUS_VALUES = [
  "OPEN",
  "APPROVED",
  "REJECTED",
] as const;

export type DiscrepancyStatusValue = (typeof DISCREPANCY_STATUS_VALUES)[number];

const idSchema = z.string().trim().min(1).max(64);

export const createReceivingSchema = z.object({
  inboundDeliveryId: idSchema,
  receivingLocationId: idSchema,
  quarantineLocationId: idSchema.optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type CreateReceivingInput = z.infer<typeof createReceivingSchema>;

export const recordReceivingItemSchema = z.object({
  purchaseOrderItemId: idSchema,
  goodBaseQty: z
    .number()
    .finite("Jumlah barang baik harus berupa angka valid.")
    .nonnegative("Jumlah barang baik tidak boleh negatif.")
    .max(999_999_999, "Jumlah barang baik terlalu besar."),
  quarantineBaseQty: z
    .number()
    .finite("Jumlah karantina/rusak harus berupa angka valid.")
    .nonnegative("Jumlah karantina/rusak tidak boleh negatif.")
    .max(999_999_999, "Jumlah karantina/rusak terlalu besar.")
    .default(0),
  notes: z.string().trim().max(300).optional().nullable(),
});

export type RecordReceivingItemInput = z.infer<typeof recordReceivingItemSchema>;

export const confirmGrnSchema = z.object({
  notes: z.string().trim().max(500).optional().nullable(),
});

export type ConfirmGrnInput = z.infer<typeof confirmGrnSchema>;

export const createDiscrepancySchema = z.object({
  receivingId: idSchema,
  productId: idSchema,
  type: z.enum(DISCREPANCY_TYPE_VALUES),
  expectedQty: z.number().finite().nonnegative(),
  actualQty: z.number().finite().nonnegative(),
  actualProductName: z.string().trim().max(200).optional().nullable(),
  description: z
    .string()
    .trim()
    .min(3, "Deskripsi selisih minimal 3 karakter.")
    .max(500),
});

export type CreateDiscrepancyInput = z.infer<typeof createDiscrepancySchema>;

export const resolveDiscrepancySchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  resolutionNote: z.string().trim().max(500).optional().nullable(),
});

export type ResolveDiscrepancyInput = z.infer<typeof resolveDiscrepancySchema>;

export const listReceivingsQuerySchema = z.object({
  warehouseId: z.string().trim().optional(),
  status: z.enum(RECEIVING_STATUS_VALUES).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListReceivingsQuery = z.infer<typeof listReceivingsQuerySchema>;

export const listDiscrepanciesQuerySchema = z.object({
  warehouseId: z.string().trim().optional(),
  receivingId: z.string().trim().optional(),
  status: z.enum(DISCREPANCY_STATUS_VALUES).optional(),
  type: z.enum(DISCREPANCY_TYPE_VALUES).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListDiscrepanciesQuery = z.infer<
  typeof listDiscrepanciesQuerySchema
>;

export const reverseGrnSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembalikan GRN minimal 3 karakter.")
    .max(500, "Alasan pembalikan GRN maksimal 500 karakter."),
});

export type ReverseGrnInput = z.infer<typeof reverseGrnSchema>;
