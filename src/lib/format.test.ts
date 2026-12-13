import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIMEZONE,
  formatCurrencyIdr,
  formatDateId,
  formatDateTimeId,
  formatNumberId,
  formatTemplate,
} from "./format";

describe("Indonesian localization formatters", () => {
  it("formats numbers using id-ID grouping", () => {
    expect(formatNumberId(12500)).toBe("12.500");
    expect(formatNumberId(1234.5, { maximumFractionDigits: 2 })).toBe("1.234,5");
  });

  it("formats IDR currency without decimals by default", () => {
    const formatted = formatCurrencyIdr(150000);
    expect(formatted).toContain("Rp");
    expect(formatted).toContain("150.000");
  });

  it("formats dates and datetimes in Asia/Jakarta by default", () => {
    // 2026-12-02T17:30:00Z is 2026-12-03 00:30 in Asia/Jakarta (UTC+7)
    const utcTimestamp = "2026-12-02T17:30:00.000Z";
    expect(DEFAULT_TIMEZONE).toBe("Asia/Jakarta");
    expect(formatDateId(utcTimestamp)).toContain("03");
    expect(formatDateId(utcTimestamp)).toContain("2026");

    const dateTime = formatDateTimeId(utcTimestamp);
    expect(dateTime).toContain("03");
    expect(dateTime).toMatch(/00[:.]30/);
  });

  it("interpolates placeholders in formatTemplate and clears missing keys", () => {
    expect(
      formatTemplate("Nonaktifkan {name} ({code})?", {
        name: "Gudang Utama",
        code: "WH-01",
      }),
    ).toBe("Nonaktifkan Gudang Utama (WH-01)?");
    expect(formatTemplate("Halo {name} {missing}!", { name: "Budi" })).toBe(
      "Halo Budi !",
    );
  });
});
