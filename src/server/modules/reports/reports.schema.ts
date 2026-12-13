import { z } from "zod";
import {
  MOVEMENT_TYPE_VALUES,
  STOCK_STATUS_VALUES,
} from "@/server/modules/inventory/inventory.schema";

const optionalDateSchema = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || !Number.isNaN(Date.parse(v)),
    "Format tanggal tidak valid.",
  )
  .optional();

export const stockReportQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  status: z.enum(STOCK_STATUS_VALUES).optional(),
  lowStockOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type StockReportQuery = z.infer<typeof stockReportQuerySchema>;

export const movementReportQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  movementType: z.enum(MOVEMENT_TYPE_VALUES).optional(),
  status: z.enum(STOCK_STATUS_VALUES).optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type MovementReportQuery = z.infer<typeof movementReportQuerySchema>;

export const performanceReportQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
});
export type PerformanceReportQuery = z.infer<
  typeof performanceReportQuerySchema
>;

export const exceptionsReportQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  discrepancyPage: z.coerce.number().int().min(1).max(10000).default(1),
  discrepancyPageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ExceptionsReportQuery = z.infer<typeof exceptionsReportQuerySchema>;

export const userActivityReportQuerySchema = z.object({
  warehouseId: z.string().trim().min(1).max(64).optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type UserActivityReportQuery = z.infer<
  typeof userActivityReportQuerySchema
>;
