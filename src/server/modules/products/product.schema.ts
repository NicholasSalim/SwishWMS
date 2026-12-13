import { z } from "zod";

export const BARCODE_TYPES = [
  "EAN13",
  "EAN8",
  "UPC_A",
  "CODE128",
  "QR",
  "INTERNAL",
] as const;

export type BarcodeTypeValue = (typeof BARCODE_TYPES)[number];

const booleanQuerySchema = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .optional();

const codeRegex = /^[A-Za-z0-9_.-]+$/;

export const createCategorySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode kategori minimal 2 karakter.")
    .max(24, "Kode kategori maksimal 24 karakter.")
    .regex(
      codeRegex,
      "Kode kategori hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.",
    )
    .transform((v) => v.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, "Nama kategori minimal 2 karakter.")
    .max(120),
  description: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
});

export const listCategoriesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  isActive: booleanQuerySchema,
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const createProductSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, "SKU minimal 2 karakter.")
    .max(48, "SKU maksimal 48 karakter.")
    .regex(
      codeRegex,
      "SKU hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.",
    )
    .transform((v) => v.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, "Nama produk minimal 2 karakter.")
    .max(160),
  description: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  categoryId: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  baseUom: z
    .string()
    .trim()
    .min(1, "Satuan dasar wajib diisi.")
    .max(16, "Satuan dasar maksimal 16 karakter.")
    .regex(/^[A-Za-z0-9_-]+$/, "Format satuan dasar tidak valid.")
    .transform((v) => v.toUpperCase()),
  minStock: z.coerce.number().int().min(0).max(1_000_000_000).default(0),
});

export const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
  categoryId: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
  minStock: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
});

export const toggleActiveSchema = z.object({
  isActive: z.boolean(),
});

export const listProductsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  categoryId: z.string().trim().max(64).optional(),
  isActive: booleanQuerySchema,
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const createUomConversionSchema = z.object({
  uomCode: z
    .string()
    .trim()
    .min(1, "Kode satuan wajib diisi.")
    .max(16)
    .regex(/^[A-Za-z0-9_-]+$/, "Format kode satuan tidak valid.")
    .transform((v) => v.toUpperCase()),
  conversionFactor: z.coerce
    .number()
    .positive("Faktor konversi harus lebih besar dari 0.")
    .max(1_000_000),
});

export const createBarcodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "Kode barcode minimal 3 karakter.")
    .max(64, "Kode barcode maksimal 64 karakter.")
    .regex(
      /^[A-Za-z0-9_.-]+$/,
      "Kode barcode hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.",
    ),
  barcodeType: z.enum(BARCODE_TYPES).default("CODE128"),
  uomCode: z
    .string()
    .trim()
    .max(16)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
  isPrimary: z.boolean().default(false),
});

export const generateInternalBarcodeSchema = z.object({
  uomCode: z
    .string()
    .trim()
    .max(16)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
  isPrimary: z.boolean().default(false),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ToggleActiveInput = z.infer<typeof toggleActiveSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type CreateUomConversionInput = z.infer<typeof createUomConversionSchema>;
export type CreateBarcodeInput = z.infer<typeof createBarcodeSchema>;
export type GenerateInternalBarcodeInput = z.infer<
  typeof generateInternalBarcodeSchema
>;
