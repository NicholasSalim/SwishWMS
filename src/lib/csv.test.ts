import { describe, expect, it } from "vitest";
import { buildCsvContent, escapeCsvCell } from "./csv";

describe("csv utilities", () => {
  it("escapes quotes, commas, and newlines per RFC 4180", () => {
    expect(escapeCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
    expect(escapeCsvCell(42)).toBe("42");
  });

  it("neutralizes spreadsheet formula-injection prefixes", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("  =CMD()")).toBe("'  =CMD()");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-10")).toBe("'-10");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell("|calc")).toBe("'|calc");
    expect(escapeCsvCell("a\tb")).toBe('"a\tb"');
    expect(escapeCsvCell("\t=1+1")).toBe('"\'\t=1+1"');
  });

  it("prefixes output with UTF-8 BOM and joins lines with CRLF", () => {
    const csv = buildCsvContent(
      ["SKU", "Qty"],
      [
        ["SKU-001", 10],
        ["SKU-002", 25],
      ],
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toBe("\uFEFFSKU,Qty\r\nSKU-001,10\r\nSKU-002,25");
  });
});
