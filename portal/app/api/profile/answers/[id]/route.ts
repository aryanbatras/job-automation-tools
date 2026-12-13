import { deleteAnswer, updateAnswer } from "@/lib/server/answers";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const entry = updateAnswer(id, await body(request));
    publishChange("profile", id);
    return json({ entry });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const confirmed = new URL(request.url).searchParams.get("confirmed");
    if (confirmed !== "true") throw new StoreError(400, "confirmation_required");
    const result = deleteAnswer(id);
    publishChange("profile", id);
    return json(result);
  });
}
