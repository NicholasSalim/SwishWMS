import { z } from "zod";

const booleanQuerySchema = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .optional();

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .optional();

const optionalEmail = z
  .string()
  .trim()
  .max(254)
  .nullable()
  .transform((v) => (v && v.length > 0 ? v.toLowerCase() : null))
  .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: "Format email tidak valid.",
  })
  .optional();

export const createPartnerSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode minimal 2 karakter.")
    .max(32, "Kode maksimal 32 karakter.")
    .regex(
      /^[A-Za-z0-9_.-]+$/,
      "Kode hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.",
    )
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(160),
  contactName: optionalText(120),
  email: optionalEmail,
  phone: optionalText(40),
  address: optionalText(300),
});

export const updatePartnerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(160).optional(),
  contactName: optionalText(120),
  email: optionalEmail,
  phone: optionalText(40),
  address: optionalText(300),
});

export const togglePartnerActiveSchema = z.object({
  isActive: z.boolean(),
});

export const listPartnersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  isActive: booleanQuerySchema,
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type PartnerKind = "supplier" | "customer";
export type CreatePartnerInput = z.infer<typeof createPartnerSchema>;
export type UpdatePartnerInput = z.infer<typeof updatePartnerSchema>;
export type TogglePartnerActiveInput = z.infer<typeof togglePartnerActiveSchema>;
export type ListPartnersQuery = z.infer<typeof listPartnersQuerySchema>;
