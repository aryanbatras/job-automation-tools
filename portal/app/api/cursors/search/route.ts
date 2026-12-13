import { advanceSearchCursor } from "@/lib/server/cursors";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const runId = String(input.runId ?? "");
    if (!runId) throw new StoreError(400, "run_id_required");
    return json(
      advanceSearchCursor({
        runId,
        keyword: String(input.keyword ?? ""),
        page: Number(input.page) || 1,
        seenIds: input.seenIds,
        exhausted: input.exhausted === true,
      }),
    );
  });
}
