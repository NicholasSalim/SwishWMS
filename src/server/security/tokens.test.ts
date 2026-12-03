import { describe, expect, it } from "vitest";
import { generateOpaqueToken, hashToken, safeCompareHex } from "./tokens";

describe("opaque tokens and SHA-256 hashing", () => {
  it("generates unique high-entropy base64url tokens", () => {
    const a = generateOpaqueToken(32);
    const b = generateOpaqueToken(32);

    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("hashes deterministically as 64-char hex without leaking raw token", () => {
    const raw = generateOpaqueToken(32);
    const hash1 = hashToken(raw);
    const hash2 = hashToken(raw);

    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash1).not.toBe(raw);
  });

  it("compares hex strings in constant time", () => {
    const hashA = hashToken("token-a");
    const hashB = hashToken("token-b");

    expect(safeCompareHex(hashA, hashA)).toBe(true);
    expect(safeCompareHex(hashA, hashB)).toBe(false);
    expect(safeCompareHex(hashA, "short")).toBe(false);
  });
});
