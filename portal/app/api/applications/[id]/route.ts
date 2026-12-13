import { getApplication } from "@/lib/server/applications";
import { tryGetRun } from "@/lib/server/runs";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const application = getApplication(id);
    return json({ application, run: application.runId ? tryGetRun(application.runId) : null });
  });
}
