import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import {
  formatDocumentNumber,
  formatPeriodKey,
  nextDocumentCode,
  type DbClient,
} from "./sequence.service";

describe("sequence.service", () => {
  it("formats period keys in Asia/Jakarta timezone", () => {
    // 2026-11-30T18:30:00Z is 2026-12-01T01:30:00+07:00 (Asia/Jakarta)
    const period = formatPeriodKey(new Date("2026-11-30T18:30:00.000Z"));
    expect(period).toBe("202612");
  });

  it("formats document numbers with 4-digit zero-padded sequence", () => {
    expect(formatDocumentNumber("GRN", "WH01", "202612", 1)).toBe(
      "GRN-WH01-202612-0001",
    );
    expect(formatDocumentNumber("PO", "WH02", "202612", 124)).toBe(
      "PO-WH02-202612-0124",
    );
  });

  it("allocates sequential document numbers using atomic raw SQL upsert", async () => {
    let counter = 0;
    const mockDb = {
      $queryRaw: vi.fn(async () => {
        counter += 1;
        return [{ last_number: counter }];
      }),
    } as unknown as DbClient;

    const first = await nextDocumentCode(
      {
        warehouseId: "wh-1",
        warehouseCode: "wh01",
        prefix: "grn",
        date: new Date("2026-12-04T05:00:00.000Z"),
      },
      mockDb,
    );
    const second = await nextDocumentCode(
      {
        warehouseId: "wh-1",
        warehouseCode: "WH01",
        prefix: "GRN",
        date: new Date("2026-12-04T05:00:00.000Z"),
      },
      mockDb,
    );

    expect(first.code).toBe("GRN-WH01-202612-0001");
    expect(first.sequenceNumber).toBe(1);
    expect(second.code).toBe("GRN-WH01-202612-0002");
    expect(second.sequenceNumber).toBe(2);
  });

  it("rejects invalid prefixes", async () => {
    await expect(
      nextDocumentCode({
        warehouseId: "wh-1",
        warehouseCode: "WH01",
        prefix: "INVALID-PREFIX!",
      }),
    ).rejects.toThrow(AppError);
  });
});
