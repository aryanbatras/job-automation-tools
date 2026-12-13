import { appendRunEvent, getRun, TERMINAL_STATUSES } from "@/lib/server/runs";
import { sseResponse, subscribeChanges } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  getRun(id);
  return sseResponse((send) => {
    send("run", getRun(id));
    const unsubscribe = subscribeChanges((change) => {
      if (change.kind !== "run" || change.id !== id) return;
      const run = getRun(id);
      send("run", run);
      if (TERMINAL_STATUSES.includes(run.status)) send("done", { id });
    });
    return unsubscribe;
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const input = await body(request);
    const run = appendRunEvent(id, {
      level: input.level === "warn" || input.level === "error" ? input.level : "info",
      type: String(input.type ?? "note"),
      message: String(input.message ?? ""),
      meta: input.meta,
    });
    return json({ accepted: true, run: { id: run.id, events: run.events.slice(-5) } });
  });
}
