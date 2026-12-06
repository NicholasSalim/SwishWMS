import { describe, expect, it } from "vitest";
import {
  isIntegerOnlyStep,
  isNonNegativeMin,
  isValidNumericPaste,
  parseStrictNonNegativeNumber,
  shouldBlockNumericKey,
} from "./numeric-input";

describe("numeric-input helpers", () => {
  it("detects non-negative min and integer-only step attributes", () => {
    expect(isNonNegativeMin(0)).toBe(true);
    expect(isNonNegativeMin("1")).toBe(true);
    expect(isNonNegativeMin("0.000001")).toBe(true);
    expect(isNonNegativeMin(-1)).toBe(false);
    expect(isNonNegativeMin(undefined)).toBe(false);

    expect(isIntegerOnlyStep(undefined)).toBe(true);
    expect(isIntegerOnlyStep(1)).toBe(true);
    expect(isIntegerOnlyStep("1")).toBe(true);
    expect(isIntegerOnlyStep("any")).toBe(false);
    expect(isIntegerOnlyStep("0.01")).toBe(false);
  });

  it("always blocks scientific notation (e/E) and plus (+), and respects negative/decimal flags", () => {
    for (const key of ["e", "E", "+"]) {
      expect(
        shouldBlockNumericKey(key, { allowNegative: true, allowDecimal: true }),
      ).toBe(true);
    }

    expect(
      shouldBlockNumericKey("-", { allowNegative: false, allowDecimal: false }),
    ).toBe(true);
    expect(
      shouldBlockNumericKey("-", { allowNegative: true, allowDecimal: false }),
    ).toBe(false);

    expect(
      shouldBlockNumericKey(".", { allowNegative: false, allowDecimal: false }),
    ).toBe(true);
    expect(
      shouldBlockNumericKey(",", { allowNegative: false, allowDecimal: false }),
    ).toBe(true);
    expect(
      shouldBlockNumericKey(".", { allowNegative: false, allowDecimal: true }),
    ).toBe(false);
  });

  it("validates pasted text and strictly parses non-negative numbers", () => {
    expect(
      isValidNumericPaste("1e3", { allowNegative: false, allowDecimal: true }),
    ).toBe(false);
    expect(
      isValidNumericPaste("e", { allowNegative: false, allowDecimal: false }),
    ).toBe(false);
    expect(
      isValidNumericPaste("-5", { allowNegative: false, allowDecimal: false }),
    ).toBe(false);
    expect(
      isValidNumericPaste("10.5", { allowNegative: false, allowDecimal: false }),
    ).toBe(false);
    expect(
      isValidNumericPaste("10.5", { allowNegative: false, allowDecimal: true }),
    ).toBe(true);
    expect(
      isValidNumericPaste("42", { allowNegative: false, allowDecimal: false }),
    ).toBe(true);

    expect(parseStrictNonNegativeNumber("", { allowDecimal: false })).toBeNull();
    expect(parseStrictNonNegativeNumber("e", { allowDecimal: true })).toBeNull();
    expect(
      parseStrictNonNegativeNumber("1e2", { allowDecimal: true }),
    ).toBeNull();
    expect(
      parseStrictNonNegativeNumber("12.5", { allowDecimal: false }),
    ).toBeNull();
    expect(parseStrictNonNegativeNumber("12.5", { allowDecimal: true })).toBe(
      12.5,
    );
    expect(parseStrictNonNegativeNumber("0", { allowDecimal: false })).toBe(0);
    expect(parseStrictNonNegativeNumber("25", { allowDecimal: false })).toBe(25);
  });
});
