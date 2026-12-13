import { readApplications } from "@/lib/server/applications";
import { syncTracker } from "@/lib/server/tracker";
import { publishChange } from "@/lib/server/events";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  return handle(() => {
    const outcome = syncTracker(readApplications());
    if (outcome.created || outcome.updated) publishChange("application", "tracker-sync");
    return json({ created: outcome.created, updated: outcome.updated, skipped: outcome.skipped });
  });
}
