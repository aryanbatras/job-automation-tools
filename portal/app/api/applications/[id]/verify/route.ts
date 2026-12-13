import { getApplication, updateApplication } from "@/lib/server/applications";
import { startRun } from "@/lib/server/runner";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { isoNow, StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const application = getApplication(id);
    const input = await body(request);

    if (input.mode === "engine") {
      if (!application.review) throw new StoreError(422, "review_token_missing");
      if (!/^\d+$/.test(application.id)) throw new StoreError(422, "numeric_job_id_required");
      const run = await startRun({
        mode: "verify",
        keywords: [],
        maxJobs: 1,
        maxPages: 1,
        applicationId: application.id,
        jobId: `linkedin-${application.id}`,
      });
      publishChange("run", run.id);
      return json({ run }, { status: 201 });
    }

    if (input.confirmed !== true) throw new StoreError(422, "confirmation_required");
    const evidence = String(input.evidence ?? "").trim();
    if (evidence.length < 10) throw new StoreError(422, "evidence_required");
    if (!["submission_unverified", "awaiting_approval"].includes(application.result)) {
      throw new StoreError(409, "application_not_verifiable");
    }
    const result = input.result === "already_applied" ? "already_applied" : "submitted";
    const updated = updateApplication(id, {
      result,
      verifiedAt: isoNow(),
      evidence: evidence.slice(0, 1000),
      reason: application.reason || "Verified against the Applied list.",
    });
    publishChange("application", id);
    return json({ application: updated });
  });
}
