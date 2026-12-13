import { nextSearchStep } from "@/lib/server/cursors";
import { handle, json, query } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle(() => {
    const runId = query(request).get("runId") ?? "";
    if (!runId) throw new StoreError(400, "run_id_required");
    return json(nextSearchStep(runId));
  });
}
