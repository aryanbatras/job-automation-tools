import { createTrackerEntry, listTracker, trackerSummary } from "@/lib/server/tracker";
import { publishChange } from "@/lib/server/events";
import { body, handle, json, query } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle(() => {
    const params = query(request);
    const entries = listTracker({
      status: params.get("status") ?? "",
      source: params.get("source") ?? "",
      query: params.get("q") ?? "",
    });
    return json({ items: entries, summary: trackerSummary(entries) });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const { entry, created } = createTrackerEntry(await body(request));
    publishChange("application", entry.id);
    return json({ entry }, { status: created ? 201 : 200 });
  });
}
