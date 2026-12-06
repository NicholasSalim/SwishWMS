export function isNonNegativeMin(min: string | number | undefined): boolean {
  if (min === undefined || min === "") return false;
  const num = Number(min);
  return Number.isFinite(num) && num >= 0;
}

export function isIntegerOnlyStep(step: string | number | undefined): boolean {
  if (step === undefined || step === "") return true;
  if (step === "any") return false;
  const num = Number(step);
  return Number.isFinite(num) && Number.isInteger(num);
}

/**
 * Returns true if a keydown event should be blocked on a numeric input.
 * Always blocks scientific notation (`e`, `E`) and explicit `+`.
 * Blocks `-` when `allowNegative` is false, and blocks `.` / `,` when `allowDecimal` is false.
 */
export function shouldBlockNumericKey(
  key: string,
  options: { allowNegative: boolean; allowDecimal: boolean },
): boolean {
  if (key === "e" || key === "E" || key === "+") {
    return true;
  }
  if (!options.allowNegative && key === "-") {
    return true;
  }
  if (!options.allowDecimal && (key === "." || key === ",")) {
    return true;
  }
  return false;
}

/**
 * Returns true if pasted text is valid for the numeric input constraints.
 * Rejects scientific notation (`1e3`), letters, signs when disallowed, and decimals when disallowed.
 */
export function isValidNumericPaste(
  rawText: string,
  options: { allowNegative: boolean; allowDecimal: boolean },
): boolean {
  const text = rawText.trim();
  if (!text) return false;
  const sign = options.allowNegative ? "-?" : "";
  const pattern = options.allowDecimal
    ? new RegExp(`^${sign}\\d+(\\.\\d+)?$`)
    : new RegExp(`^${sign}\\d+$`);
  return pattern.test(text);
}

/**
 * Strictly parses a non-negative numeric input string.
 * Rejects empty strings, scientific notation (`1e2`), non-digits, negatives,
 * and decimals when `allowDecimal` is false.
 */
export function parseStrictNonNegativeNumber(
  rawValue: string,
  options: { allowDecimal: boolean },
): number | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  if (!isValidNumericPaste(trimmed, { allowNegative: false, allowDecimal: options.allowDecimal })) {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}
