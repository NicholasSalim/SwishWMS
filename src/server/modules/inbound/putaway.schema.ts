import { z } from "zod";

export const PUTAWAY_STATUS_VALUES = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
] as const;

export type PutawayStatusValue = (typeof PUTAWAY_STATUS_VALUES)[number];

const idSchema = z.string().trim().min(1).max(64);

export const confirmPutawaySchema = z.object({
  toLocationId: idSchema,
  qty: z
    .number()
    .finite("Jumlah putaway harus berupa angka valid.")
    .positive("Jumlah putaway harus lebih besar dari nol."),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type ConfirmPutawayInput = z.infer<typeof confirmPutawaySchema>;

export const listPutawayTasksQuerySchema = z.object({
  warehouseId: z.string().trim().optional(),
  status: z.enum(PUTAWAY_STATUS_VALUES).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListPutawayTasksQuery = z.infer<typeof listPutawayTasksQuerySchema>;
