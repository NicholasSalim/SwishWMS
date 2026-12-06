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

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const body = await parseJsonBody(request, barcodeLookupSchema);
    const result = await lookupBarcode(session.actor, body);
    return NextResponse.json(result);
  });
}
