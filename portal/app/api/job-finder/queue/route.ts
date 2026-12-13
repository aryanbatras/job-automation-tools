import { queueFinderRows } from "@/lib/server/job-finder";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const result = queueFinderRows(Array.isArray(input.emails) ? input.emails.map(String) : undefined);
    publishChange("job", "finder-queue");
    return json(result);
  });
}
