import { readSuggestions, recordSuggestions } from "@/lib/server/suggestions";
import { startRun } from "@/lib/server/runner";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json(readSuggestions()));
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    if (Array.isArray(input.items)) {
      const added = recordSuggestions(input.items as Record<string, unknown>[]);
      publishChange("suggestion", "batch");
      return json({ added }, { status: 201 });
    }
    const run = await startRun({ mode: "profile" });
    publishChange("run", run.id);
    return json({ run }, { status: 201 });
  });
}
