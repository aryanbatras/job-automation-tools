import { reviewSuggestion } from "@/lib/server/suggestions";
import { publishChange } from "@/lib/server/events";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const suggestion = reviewSuggestion(id, "rejected");
    publishChange("suggestion", id);
    return json({ suggestion });
  });
}
