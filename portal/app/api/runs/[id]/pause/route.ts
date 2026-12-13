import { appendRunEvent, getRun, updateRun } from "@/lib/server/runs";
import { recordFailure } from "@/lib/server/failures";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    getRun(id);
    const input = await body(request);
    const reason = String(input.reason ?? "paused").slice(0, 80);
    const message = String(input.message ?? "").slice(0, 500);
    if (!/^[a-z_]+$/.test(reason)) throw new StoreError(422, "invalid_reason");
    appendRunEvent(id, { level: "warn", type: "paused", message: message || reason, meta: { reason } });
    const status = input.awaitingApproval === true || reason === "awaiting_approval" ? "awaiting_approval" : "paused";
    const run = updateRun(id, {
      status,
      error: { reason, message: message || reason, jobId: input.jobId ? String(input.jobId) : null },
    });
    // A red validation stop is saved in the notebook so the same field, step,
    // and job can be fixed and resumed without repeating the form.
    if (["red_validation", "field_validation_error", "invalid_field"].includes(reason)) {
      recordFailure({
        runId: id,
        jobId: input.jobId,
        reason,
        step: input.step,
        fieldLabel: input.fieldLabel,
        errorText: input.errorText ?? message,
      });
    }
    publishChange("run", id);
    return json({ run, stop: true });
  });
}
