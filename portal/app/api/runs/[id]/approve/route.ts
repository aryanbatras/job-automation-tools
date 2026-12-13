import { approveApplication, getApplication } from "@/lib/server/applications";
import { finishRun, getRun } from "@/lib/server/runs";
import { startRun, stopRun } from "@/lib/server/runner";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const run = getRun(id);
    const input = await body(request);
    if (input.confirmed !== true) throw new StoreError(422, "confirmation_required");
    const applicationId = String(input.applicationId ?? "");
    const application = getApplication(applicationId);
    if (!application.approvedAt) approveApplication(applicationId);
    if (!["awaiting_approval", "paused", "running"].includes(run.status)) {
      throw new StoreError(409, "run_not_awaiting_approval");
    }
    // The paused review run would otherwise block the submit run it authorizes.
    if (run.agent.pid) stopRun(id);
    else finishRun(id, "completed", { summary: "Approved; submit run started." });
    const submit = await startRun({
      mode: "submit",
      keywords: [],
      maxJobs: 1,
      maxPages: 1,
      applicationId,
      jobId: application.source === "linkedin" ? `linkedin-${application.id}` : null,
    });
    publishChange("application", applicationId);
    publishChange("run", submit.id);
    return json({ run: submit }, { status: 201 });
  });
}
