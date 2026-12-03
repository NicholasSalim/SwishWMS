import { hash, verify } from "@node-rs/argon2";

export const PASSWORD_POLICY = {
  minLength: 12,
  maxLength: 128,
} as const;

const ARGON2_OPTIONS = {
  memoryCost: 19_456, // 19 MiB (OWASP minimum recommendation for Argon2id)
  timeCost: 2,
  outputLen: 32,
  parallelism: 1,
};

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
}

export function validatePasswordPolicy(password: string): PasswordValidationResult {
  const errors: string[] = [];

  if (password.length < PASSWORD_POLICY.minLength) {
    errors.push(
      `Kata sandi minimal ${PASSWORD_POLICY.minLength} karakter.`,
    );
  }
  if (password.length > PASSWORD_POLICY.maxLength) {
    errors.push(
      `Kata sandi maksimal ${PASSWORD_POLICY.maxLength} karakter.`,
    );
  }
  if (!/[a-z]/.test(password)) {
    errors.push("Kata sandi harus mengandung minimal satu huruf kecil.");
  }
  if (!/[A-Z]/.test(password)) {
    errors.push("Kata sandi harus mengandung minimal satu huruf besar.");
  }
  if (!/[0-9]/.test(password)) {
    errors.push("Kata sandi harus mengandung minimal satu angka.");
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push("Kata sandi harus mengandung minimal satu simbol.");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, ARGON2_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  plainPassword: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}
