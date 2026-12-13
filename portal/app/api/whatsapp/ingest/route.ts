import { ingestWhatsApp, recordWhatsAppMessages } from "@/lib/server/whatsapp";
import { getRun } from "@/lib/server/runs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    if (!Array.isArray(input.messages)) throw new StoreError(400, "messages_required");
    const channel = String(input.channel ?? "");
    const runId = String(input.runId ?? "");
    const discovered = (Array.isArray(input.discovered) ? input.discovered : [])
      .map((item) => String(item ?? "").trim())
      .filter(Boolean)
      .slice(0, 40);
    let collect = false;
    if (runId) {
      const run = getRun(runId);
      // A channel read always collects job links; there is no scan-only mode.
      collect = run.mode === "whatsapp";
    }
    const result = collect
      ? ingestWhatsApp(channel, input.messages as Record<string, unknown>[], discovered, runId || null)
      : {
          store: recordWhatsAppMessages(channel, input.messages as Record<string, unknown>[], discovered, runId || null),
          added: [],
          jobs: [],
          duplicates: 0,
        };
    publishChange("whatsapp", "messages");
    if (result.jobs.length > 0) publishChange("job", "whatsapp");
    return json(
      {
        channel: result.store.channel,
        capturedAt: result.store.capturedAt,
        count: result.added.length,
        duplicates: result.duplicates,
        jobs: result.jobs.map((job) => ({ id: job.id, title: job.title, url: job.url, source: job.source })),
      },
      { status: 201 },
    );
  });
}
