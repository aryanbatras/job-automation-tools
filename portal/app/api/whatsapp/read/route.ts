import { startRun } from "@/lib/server/runner";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input: Record<string, unknown> = await body(request).catch(() => ({} as Record<string, unknown>));
    const channels = (Array.isArray(input.channels) ? input.channels.map(String) : [String(input.channel ?? "")])
      .map((value) => value.trim())
      .filter(Boolean)
      .slice(0, 10);
    const filters = Array.isArray(input.filters)
      ? input.filters.map(String).map((value) => value.trim()).filter(Boolean).slice(0, 20)
      : [];
    const rawSince = Number(input.sinceDays);
    const sinceDays = Number.isFinite(rawSince) && rawSince >= 0 ? Math.min(Math.round(rawSince), 365) : 7;
    const run = await startRun({
      mode: "whatsapp",
      maxJobs: 1,
      maxPages: 1,
      channels,
      filters,
      remoteOnly: input.remoteOnly === true,
      linksOnly: input.linksOnly === true,
      sinceDays,
    });
    publishChange("run", run.id);
    return json({ run }, { status: 201 });
  });
}
