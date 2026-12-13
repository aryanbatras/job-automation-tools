import { sendEmailDraft } from "@/lib/server/email";
import { publishChange } from "@/lib/server/events";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const draft = await sendEmailDraft(id);
    publishChange("email", id);
    publishChange("application", draft.jobId);
    return json({ draft });
  });
}
