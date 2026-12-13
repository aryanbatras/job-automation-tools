import { removeTrackerEntry, updateTrackerEntry } from "@/lib/server/tracker";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const entry = updateTrackerEntry(id, await body(request));
    publishChange("application", id);
    return json({ entry });
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const result = removeTrackerEntry(id);
    publishChange("application", id);
    return json(result);
  });
}
