import { z } from "zod";

export const STOCK_STATUS_VALUES = [
  "AVAILABLE",
  "QUARANTINE",
  "DAMAGED",
  "STAGED",
  "IN_TRANSIT",
] as const;

export type StockStatusValue = (typeof STOCK_STATUS_VALUES)[number];

export const MOVEMENT_TYPE_VALUES = [
  "INBOUND_RECEIPT",
  "PUTAWAY",
  "TRANSFER",
  "PICK_STAGE",
  "OUTBOUND_DISPATCH",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "RETURN_RECEIPT",
  "STATUS_CHANGE",
  "REVERSAL",
] as const;

export type MovementTypeValue = (typeof MOVEMENT_TYPE_VALUES)[number];

export const RESERVATION_STATUS_VALUES = [
  "ACTIVE",
  "RELEASED",
  "FULFILLED",
  "CANCELLED",
] as const;

export type ReservationStatusValue = (typeof RESERVATION_STATUS_VALUES)[number];

export const stockStatusSchema = z.enum(STOCK_STATUS_VALUES);
export const movementTypeSchema = z.enum(MOVEMENT_TYPE_VALUES);

const idSchema = z.string().trim().min(1).max(64);

export const postMovementInputSchema = z.object({
  warehouseId: idSchema,
  locationId: idSchema,
  productId: idSchema,
  movementType: movementTypeSchema,
  status: stockStatusSchema,
  qtyDelta: z
    .number()
    .finite("Jumlah pergerakan harus berupa angka valid.")
    .refine((v) => v !== 0, "Jumlah pergerakan tidak boleh nol."),
  referenceType: z.string().trim().min(1).max(50),
  referenceId: z.string().trim().min(1).max(80),
  referenceCode: z.string().trim().max(80).optional().nullable(),
  idempotencyKey: z.string().trim().min(1).max(160),
  reason: z.string().trim().max(300).optional().nullable(),
  actorId: idSchema.optional().nullable(),
});

export type PostMovementInput = z.infer<typeof postMovementInputSchema>;

export const transferInventoryInputSchema = z.object({
  warehouseId: idSchema,
  fromLocationId: idSchema,
  toLocationId: idSchema,
  productId: idSchema,
  fromStatus: stockStatusSchema,
  toStatus: stockStatusSchema,
  qty: z
    .number()
    .finite("Jumlah pemindahan harus berupa angka valid.")
    .positive("Jumlah pemindahan harus lebih besar dari nol."),
  movementType: z.enum(["PUTAWAY", "TRANSFER", "PICK_STAGE", "STATUS_CHANGE"]),
  referenceType: z.string().trim().min(1).max(50),
  referenceId: z.string().trim().min(1).max(80),
  referenceCode: z.string().trim().max(80).optional().nullable(),
  idempotencyKey: z.string().trim().min(1).max(140),
  reason: z.string().trim().max(300).optional().nullable(),
  actorId: idSchema.optional().nullable(),
});

export type TransferInventoryInput = z.infer<typeof transferInventoryInputSchema>;

export const reserveStockInputSchema = z.object({
  warehouseId: idSchema,
  locationId: idSchema,
  productId: idSchema,
  referenceType: z.string().trim().min(1).max(50),
  referenceId: z.string().trim().min(1).max(80),
  qty: z
    .number()
    .finite("Jumlah reservasi harus berupa angka valid.")
    .positive("Jumlah reservasi harus lebih besar dari nol."),
  idempotencyKey: z.string().trim().min(1).max(160),
  actorId: idSchema.optional().nullable(),
});

export type ReserveStockInput = z.infer<typeof reserveStockInputSchema>;

export const listBalancesQuerySchema = z.object({
  warehouseId: z.string().trim().optional(),
  locationId: z.string().trim().optional(),
  productId: z.string().trim().optional(),
  status: stockStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
  includeZero: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListBalancesQuery = z.infer<typeof listBalancesQuerySchema>;

export const listMovementsQuerySchema = z.object({
  warehouseId: z.string().trim().optional(),
  locationId: z.string().trim().optional(),
  productId: z.string().trim().optional(),
  movementType: movementTypeSchema.optional(),
  status: stockStatusSchema.optional(),
  referenceType: z.string().trim().max(50).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;
