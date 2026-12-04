import { z } from "zod";

export const LOCATION_LEVELS = [
  "ZONE",
  "AISLE",
  "RACK",
  "SHELF",
  "BIN",
] as const;

export const LOCATION_TYPES = [
  "RECEIVING",
  "STORAGE",
  "QUARANTINE",
  "STAGING",
  "DISPATCH",
  "DAMAGED",
] as const;

export type LocationLevelValue = (typeof LOCATION_LEVELS)[number];
export type LocationTypeValue = (typeof LOCATION_TYPES)[number];

const booleanQuerySchema = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .optional();

export const createWarehouseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode gudang minimal 2 karakter.")
    .max(24, "Kode gudang maksimal 24 karakter.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Kode gudang hanya boleh berisi huruf, angka, tanda hubung, atau garis bawah.",
    )
    .transform((v) => v.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, "Nama gudang minimal 2 karakter.")
    .max(120, "Nama gudang maksimal 120 karakter."),
  address: z
    .string()
    .trim()
    .max(300, "Alamat maksimal 300 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  timezone: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .default("Asia/Jakarta"),
});

export const updateWarehouseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama gudang minimal 2 karakter.")
    .max(120, "Nama gudang maksimal 120 karakter.")
    .optional(),
  address: z
    .string()
    .trim()
    .max(300, "Alamat maksimal 300 karakter.")
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
  timezone: z.string().trim().min(2).max(64).optional(),
});

export const toggleActiveSchema = z.object({
  isActive: z.boolean(),
});

export const listWarehousesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  isActive: booleanQuerySchema,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const createLocationSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Kode lokasi wajib diisi.")
    .max(32, "Kode lokasi maksimal 32 karakter.")
    .regex(
      /^[A-Za-z0-9_.-]+$/,
      "Kode lokasi hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.",
    )
    .transform((v) => v.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, "Nama lokasi minimal 2 karakter.")
    .max(120, "Nama lokasi maksimal 120 karakter."),
  level: z.enum(LOCATION_LEVELS),
  type: z.enum(LOCATION_TYPES).default("STORAGE"),
  parentId: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const updateLocationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama lokasi minimal 2 karakter.")
    .max(120, "Nama lokasi maksimal 120 karakter.")
    .optional(),
  level: z.enum(LOCATION_LEVELS).optional(),
  type: z.enum(LOCATION_TYPES).optional(),
  parentId: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
});

export const listLocationsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  level: z.enum(LOCATION_LEVELS).optional(),
  type: z.enum(LOCATION_TYPES).optional(),
  isActive: booleanQuerySchema,
  parentId: z.string().trim().max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;
export type ToggleActiveInput = z.infer<typeof toggleActiveSchema>;
export type ListWarehousesQuery = z.infer<typeof listWarehousesQuerySchema>;
export type CreateLocationInput = z.infer<typeof createLocationSchema>;
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
export type ListLocationsQuery = z.infer<typeof listLocationsQuerySchema>;
