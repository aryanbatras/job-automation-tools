import { prepareTask } from "@/lib/server/task-bridge";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const result = await prepareTask({
      runId: String(input.runId ?? ""),
      task: String(input.task ?? ""),
      jobId: input.jobId ? String(input.jobId) : null,
      review: input.review ? String(input.review) : null,
      step: input.step ? String(input.step) : null,
      field: input.field === undefined || input.field === null ? null : Number(input.field),
      answerId: input.answerId ? String(input.answerId) : null,
      keyword: input.keyword ? String(input.keyword) : null,
      page: input.page === undefined || input.page === null ? null : Number(input.page),
      limit: input.limit === undefined || input.limit === null ? null : Number(input.limit),
      sinceDays: input.sinceDays === undefined || input.sinceDays === null ? null : Number(input.sinceDays),
    });
    return json(result);
  });
}
