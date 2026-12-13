import { annotateFailure, listFailures, recordFailure } from "@/lib/server/failures";
import { body, handle, json, query } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle(() => json({ items: listFailures(Number(query(request).get("limit")) || 50) }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    return json({ failure: recordFailure(input) }, { status: 201 });
  });
}

export async function PATCH(request: Request) {
  return handle(async () => {
    const input = await body(request);
    return json({ failure: annotateFailure(String(input.id ?? ""), input) });
  });
}
