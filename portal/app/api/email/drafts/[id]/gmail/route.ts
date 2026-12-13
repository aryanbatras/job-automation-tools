import { prepareGmailSend, recordGmailSent } from "@/lib/server/email";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    return json(prepareGmailSend(id));
  });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const draft = recordGmailSent(id, await body(request));
    publishChange("email", id);
    publishChange("application", draft.jobId);
    return json({ draft });
  });
}
