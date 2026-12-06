import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { handleApiRoute, requireSession } from "@/server/http/route";
import { listBalancesQuerySchema } from "@/server/modules/inventory/inventory.schema";
import { listInventoryBalances } from "@/server/modules/inventory/inventory.service";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const rawParams: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      if (v.trim() !== "") {
        rawParams[k] = v;
      }
    }

    const parsed = listBalancesQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      throw validationError(
        parsed.error.issues[0]?.message ?? "Parameter pencarian tidak valid.",
      );
    }

    const result = await listInventoryBalances(session.actor, parsed.data);
    return NextResponse.json(result);
  });
}
