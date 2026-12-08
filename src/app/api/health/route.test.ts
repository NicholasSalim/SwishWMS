import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/prisma";
import { resetHealthCacheForTest } from "@/server/health/probe";
import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => {
    resetHealthCacheForTest();
    vi.restoreAllMocks();
  });

  it("returns 200 with ok status payload and X-Request-Id", async () => {
    const response = await GET(new Request("http://localhost/api/health"));
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Request-Id")).toBeTruthy();

    const body = (await response.json()) as {
      status: string;
      service: string;
      timestamp: string;
    };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("swish-wms");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("returns 200 with database ok on ?deep=true when DB responds", async () => {
    vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([{ "?column?": 1 }]);
    const response = await GET(
      new Request("http://localhost/api/health?deep=true"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      status: string;
      database: string;
      dbLatencyMs: number;
    };
    expect(body.status).toBe("ok");
    expect(body.database).toBe("ok");
    expect(typeof body.dbLatencyMs).toBe("number");
  });

  it("returns 503 degraded on ?deep=true when DB fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma, "$queryRaw").mockRejectedValueOnce(
      new Error("Connection refused"),
    );
    const response = await GET(
      new Request("http://localhost/api/health?deep=true"),
    );
    expect(response.status).toBe(503);
    const body = (await response.json()) as {
      status: string;
      database: string;
    };
    expect(body.status).toBe("degraded");
    expect(body.database).toBe("error");
  });
});
