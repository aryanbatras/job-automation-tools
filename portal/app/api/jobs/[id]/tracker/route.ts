import { getJob, trackJob, type TrackerAction } from "@/lib/server/jobs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ACTIONS: TrackerAction[] = [
  "applied",
  "rejected",
  "interview",
  "offer",
  "follow_up",
  "clear_follow_up",
  "archive",
  "unarchive",
];

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    getJob(id);
    const input = await body(request);
    const action = String(input.action ?? "") as TrackerAction;
    if (!ACTIONS.includes(action)) throw new StoreError(422, "invalid_tracker_action");
    const job = trackJob(id, action);
    publishChange("job", id);
    return json({ job });
  });
}
