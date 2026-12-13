import { getJob, patchJob, setJobRun } from "@/lib/server/jobs";
import { startRun } from "@/lib/server/runner";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const job = getJob(id);
    const input = await body(request);
    const mode = input.mode === "auto" ? "auto" : "review";
    if (mode === "auto") {
      if (job.source !== "linkedin") throw new StoreError(422, "auto_linkedin_only");
      if (!job.easyApply) throw new StoreError(422, "easy_apply_required");
    }
    if (job.source === "linkedin" && !/^\d+$/.test(job.sourceJobId)) throw new StoreError(422, "invalid_linkedin_job");

    const run = await startRun({
      mode,
      keywords: [],
      maxJobs: 1,
      maxPages: 1,
      authorized: mode === "auto" && input.authorized === true,
      jobId: job.id,
    });
    patchJob(id, { status: "reviewing" });
    setJobRun(id, run.id);
    publishChange("run", run.id);
    publishChange("job", id);
    return json({ run }, { status: 201 });
  });
}
