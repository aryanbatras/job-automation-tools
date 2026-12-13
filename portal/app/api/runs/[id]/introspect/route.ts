import { failuresForRun } from "@/lib/server/failures";
import { getRun } from "@/lib/server/runs";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Everything a person or an agent needs to fix a hard stop: the run, the job,
 * the step, the field, the message, and the saved failure notes.
 */
export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const run = getRun(id);
    const failures = failuresForRun(id);
    const last = failures[0] ?? null;
    return json({
      run: {
        id: run.id,
        mode: run.mode,
        kind: run.kind,
        status: run.status,
        cursor: run.cursor,
        current: run.current,
        error: run.error,
      },
      jobId: last?.jobId ?? (run.current?.jobId ? `linkedin-${run.current.jobId}` : run.error?.jobId ?? null),
      step: last?.step ?? run.current?.step ?? null,
      fieldLabel: last?.fieldLabel ?? "",
      errorText: last?.errorText ?? run.error?.message ?? "",
      failures,
      lastEvents: run.events.slice(-10),
    });
  });
}
