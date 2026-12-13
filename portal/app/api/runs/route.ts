import { listRuns, runSummary, type RunMode } from "@/lib/server/runs";
import { startRun } from "@/lib/server/runner";
import { publishChange } from "@/lib/server/events";
import { body, handle, json, query } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle(() => {
    const params = query(request);
    return json({
      items: listRuns({
        status: params.get("status") ?? "",
        mode: params.get("mode") ?? "",
        limit: Number(params.get("limit")) || 40,
      }).map(runSummary),
    });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const run = await startRun({
      mode: String(input.mode ?? "review") as RunMode,
      keywords: Array.isArray(input.keywords) ? input.keywords.map(String) : [],
      excludeWords: Array.isArray(input.excludeWords) ? input.excludeWords.map(String) : [],
      maxJobs: Number(input.maxJobs) || undefined,
      maxPages: Number(input.maxPages) || undefined,
      authorized: input.authorized === true,
      jobId: input.jobId ? String(input.jobId) : null,
      applicationId: input.applicationId ? String(input.applicationId) : null,
      channels: Array.isArray(input.channels) ? input.channels.map(String) : [],
      filters: Array.isArray(input.filters) ? input.filters.map(String) : [],
      remoteOnly: input.remoteOnly === true,
      linksOnly: input.linksOnly === true,
      sinceDays: input.sinceDays === undefined || input.sinceDays === null ? undefined : Number(input.sinceDays),
      maxPosts: Number(input.maxPosts) || undefined,
      templateId: input.templateId ? String(input.templateId) : null,
      recipientIds: Array.isArray(input.recipientIds) ? input.recipientIds.map(String) : [],
    });
    publishChange("run", run.id);
    return json({ run }, { status: 201 });
  });
}
