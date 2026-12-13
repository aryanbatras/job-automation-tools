import { deleteEmailDraft, updateEmailDraft } from "@/lib/server/email";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const draft = updateEmailDraft(id, await body(request));
    publishChange("email", id);
    return json({ draft });
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const draft = deleteEmailDraft(id);
    publishChange("email", id);
    return json({ removed: draft.id });
  });
}
