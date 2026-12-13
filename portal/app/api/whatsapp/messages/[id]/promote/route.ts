import { getMessage, markPromoted, messageIsRemote } from "@/lib/server/whatsapp";
import { upsertJob } from "@/lib/server/jobs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const message = getMessage(id);
    if (message.promotedJobId) throw new StoreError(409, "message_already_promoted");
    const input = await body(request);
    const url = String(input.url ?? message.links[0]?.url ?? "");
    if (!url) throw new StoreError(422, "message_has_no_link");
    const firstLine = message.text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 2);
    const remote = messageIsRemote(message.text);
    const { job } = upsertJob({
      url,
      title: String(input.title ?? firstLine ?? "").slice(0, 140),
      company: String(input.company ?? ""),
      location: String(input.location ?? (remote ? "Remote" : "")),
      workplace: remote ? "remote" : "unknown",
      notes: `From WhatsApp (${message.channel}): ${message.text.slice(0, 2000)}`,
      source: "whatsapp",
      status: "discovered",
    });
    markPromoted(id, job.id);
    publishChange("job", job.id);
    publishChange("whatsapp", id);
    return json({ job }, { status: 201 });
  });
}
