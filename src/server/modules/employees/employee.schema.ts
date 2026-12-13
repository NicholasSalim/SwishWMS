import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .min(1, "Email wajib diisi.")
  .email("Format email tidak valid.")
  .max(254)
  .transform((v) => v.toLowerCase());

export const createEmployeeSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(2, "ID karyawan minimal 2 karakter.")
    .max(32, "ID karyawan maksimal 32 karakter.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "ID karyawan hanya boleh berisi huruf, angka, tanda hubung, atau garis bawah.",
    )
    .transform((v) => v.toUpperCase()),
  email: emailSchema,
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  roleIds: z
    .array(z.string().min(1))
    .min(1, "Pilih minimal satu peran untuk karyawan."),
  warehouseIds: z
    .array(z.string().min(1))
    .min(1, "Pilih minimal satu gudang untuk karyawan."),
});

export const updateEmployeeSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120)
    .optional(),
  email: emailSchema.optional(),
  roleIds: z
    .array(z.string().min(1))
    .min(1, "Karyawan harus memiliki minimal satu peran.")
    .optional(),
  warehouseIds: z
    .array(z.string().min(1))
    .min(1, "Karyawan harus memiliki minimal satu gudang.")
    .optional(),
});

export const adminRecoverEmployeeSchema = z.object({
  verificationNote: z
    .string()
    .trim()
    .min(5, "Catat hasil verifikasi identitas karyawan (minimal 5 karakter).")
    .max(500),
  newEmail: emailSchema.optional(),
});

export const listEmployeesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z
    .enum(["PENDING_ACTIVATION", "ACTIVE", "DEACTIVATED"])
    .optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type AdminRecoverEmployeeInput = z.infer<
  typeof adminRecoverEmployeeSchema
>;
export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;
