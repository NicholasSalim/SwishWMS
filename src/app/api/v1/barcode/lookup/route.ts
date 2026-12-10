import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  handleApiRoute,
  parseJsonBody,
  requireSession,
} from "@/server/http/route";
import {
  barcodeLookupSchema,
  lookupBarcode,
} from "@/server/modules/barcode/barcode.service";
import { enforceRateLimit } from "@/server/security/rate-limit";

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    await enforceRateLimit({
      bucketKey: `barcode-lookup:user:${session.actor.userId}`,
      maxRequests: 120,
      windowSeconds: 60,
    });
    const body = await parseJsonBody(request, barcodeLookupSchema);
    const result = await lookupBarcode(session.actor, body);
    return NextResponse.json(result);
  });
}
