import { validationError } from "@/lib/errors";

/**
 * Units of measure that represent continuous physical measurements
 * (weight, volume, length, area) where fractional/decimal quantities are valid.
 * All discrete/countable units (PCS, BOX, KARTON, BDL, PALLET, UNIT, SET, etc.)
 * require whole-number (integer) quantities.
 */
export const FRACTIONAL_UOM_CODES: ReadonlySet<string> = new Set([
  "KG",
  "G",
  "GR",
  "GRAM",
  "TON",
  "MT",
  "L",
  "LT",
  "LTR",
  "LITER",
  "ML",
  "M",
  "CM",
  "MM",
  "M2",
  "M3",
  "FT",
  "YD",
]);

export function isFractionalUom(uomCode: string | null | undefined): boolean {
  if (!uomCode) return false;
  return FRACTIONAL_UOM_CODES.has(uomCode.trim().toUpperCase());
}

export function assertValidQtyForUom(
  qty: number,
  uomCode: string,
  fieldLabel = "Jumlah",
): void {
  if (!Number.isFinite(qty)) {
    throw validationError(`${fieldLabel} harus berupa angka yang valid.`);
  }
  if (!isFractionalUom(uomCode) && !Number.isInteger(qty)) {
    throw validationError(
      `${fieldLabel} untuk satuan ${uomCode.toUpperCase()} harus berupa bilangan bulat (tidak boleh desimal).`,
    );
  }
}
