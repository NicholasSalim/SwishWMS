import { z } from "zod";
import { validatePasswordPolicy } from "@/server/security/password";

const emailSchema = z
  .string()
  .trim()
  .min(1, "Email wajib diisi.")
  .email("Format email tidak valid.")
  .max(254, "Email terlalu panjang.")
  .transform((val) => val.toLowerCase());

const strongPasswordSchema = z.string().superRefine((password, ctx) => {
  const result = validatePasswordPolicy(password);
  if (!result.valid) {
    for (const message of result.errors) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message,
      });
    }
  }
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Kata sandi wajib diisi.").max(128),
});

export const activateAccountSchema = z.object({
  token: z.string().trim().min(16, "Token aktivasi tidak valid."),
  password: strongPasswordSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Token reset kata sandi tidak valid."),
  password: strongPasswordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi.").max(128),
  newPassword: strongPasswordSchema,
});

export const requestEmailChangeSchema = z.object({
  currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi.").max(128),
  newEmail: emailSchema,
});

export const verifyEmailChangeSchema = z.object({
  token: z.string().trim().min(16, "Token verifikasi email tidak valid."),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ActivateAccountInput = z.infer<typeof activateAccountSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RequestEmailChangeInput = z.infer<typeof requestEmailChangeSchema>;
export type VerifyEmailChangeInput = z.infer<typeof verifyEmailChangeSchema>;
