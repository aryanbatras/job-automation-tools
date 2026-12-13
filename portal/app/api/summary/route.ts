import { companySummaries, queueCounts } from "@/lib/server/jobs";
import { activeRun, listRuns } from "@/lib/server/runs";
import { json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  const jobs = queueCounts();
  const run = activeRun();
  return json({
    jobs: jobs.total,
    runs: run ? 1 : listRuns({ limit: 200 }).filter((item) => item.status === "paused" || item.status === "awaiting_approval").length,
    companies: companySummaries().length,
  });
}
