import { describe, expect, it } from "vitest";
import {
  hashPassword,
  validatePasswordPolicy,
  verifyPassword,
} from "./password";

describe("password policy and Argon2id hashing", () => {
  it("rejects weak passwords with clear Indonesian messages", () => {
    const shortResult = validatePasswordPolicy("Ab1!");
    expect(shortResult.valid).toBe(false);
    expect(shortResult.errors.length).toBeGreaterThan(0);

    const noSymbol = validatePasswordPolicy("StrongPass1234");
    expect(noSymbol.valid).toBe(false);
    expect(noSymbol.errors.some((e) => e.includes("simbol"))).toBe(true);

    const noUpper = validatePasswordPolicy("strongpass123!");
    expect(noUpper.valid).toBe(false);

    const noDigit = validatePasswordPolicy("StrongPassWord!");
    expect(noDigit.valid).toBe(false);
  });

  it("accepts passwords meeting all policy rules", () => {
    const result = validatePasswordPolicy("SwishWMS#2026!");
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("hashes with Argon2id and verifies matching/non-matching passwords", async () => {
    const plain = "GudangAman#2026!";
    const hashed = await hashPassword(plain);

    expect(hashed).toMatch(/^\$argon2id\$/);
    expect(hashed).not.toContain(plain);
    expect(await verifyPassword(hashed, plain)).toBe(true);
    expect(await verifyPassword(hashed, "WrongPassword#2026!")).toBe(false);
    expect(await verifyPassword("corrupted-hash", plain)).toBe(false);
  });
});
