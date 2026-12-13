import { appendRunEvent, finishRun, getRun } from "@/lib/server/runs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    getRun(id);
    const input = await body(request);
    const summary = String(input.summary ?? "").slice(0, 1000);
    appendRunEvent(id, { type: "completed", message: summary || "Run completed." });
    const run = finishRun(id, "completed", { summary });
    publishChange("run", id);
    return json({ run, stop: true });
  });
}
