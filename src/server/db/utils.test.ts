import { describe, expect, it } from "vitest";
import {
  buildPaginationMeta,
  isUniqueConstraintError,
  normalizePagination,
} from "./utils";

describe("server/db/utils", () => {
  it("detects Prisma P2002 unique constraint errors only", () => {
    expect(isUniqueConstraintError({ code: "P2002" })).toBe(true);
    expect(isUniqueConstraintError({ code: "P2025" })).toBe(false);
    expect(isUniqueConstraintError(new Error("boom"))).toBe(false);
    expect(isUniqueConstraintError(null)).toBe(false);
    expect(isUniqueConstraintError("P2002")).toBe(false);
  });

  it("normalizes page, pageSize, skip, and take within bounds", () => {
    expect(normalizePagination({})).toEqual({
      page: 1,
      pageSize: 25,
      skip: 0,
      take: 25,
    });
    expect(normalizePagination({ page: 0, pageSize: -5 })).toEqual({
      page: 1,
      pageSize: 1,
      skip: 0,
      take: 1,
    });
    expect(normalizePagination({ page: 3, pageSize: 500 })).toEqual({
      page: 3,
      pageSize: 100,
      skip: 200,
      take: 100,
    });
    expect(normalizePagination({ page: 2, pageSize: 150 }, 200)).toEqual({
      page: 2,
      pageSize: 150,
      skip: 150,
      take: 150,
    });
  });

  it("builds pagination metadata with totalPages >= 1", () => {
    expect(buildPaginationMeta(1, 25, 0)).toEqual({
      page: 1,
      pageSize: 25,
      total: 0,
      totalPages: 1,
    });
    expect(buildPaginationMeta(2, 25, 50)).toEqual({
      page: 2,
      pageSize: 25,
      total: 50,
      totalPages: 2,
    });
    expect(buildPaginationMeta(2, 25, 51)).toEqual({
      page: 2,
      pageSize: 25,
      total: 51,
      totalPages: 3,
    });
  });
});
