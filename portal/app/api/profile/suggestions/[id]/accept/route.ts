import { applySuggestion } from "@/lib/server/profile";
import { getSuggestion, reviewSuggestion } from "@/lib/server/suggestions";
import { runPreflight } from "@/lib/server/preflight";
import { publishChange } from "@/lib/server/events";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const suggestion = getSuggestion(id);
    const profile = applySuggestion(suggestion.path, suggestion.value);
    const reviewed = reviewSuggestion(id, "accepted");
    publishChange("profile", "profile");
    return json({ suggestion: reviewed, profile, preflight: await runPreflight() });
  });
}
