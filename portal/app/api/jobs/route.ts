import { listJobs, upsertJob } from "@/lib/server/jobs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json, query } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle(() => {
    const params = query(request);
    return json(
      listJobs({
        q: params.get("q") ?? "",
        status: params.get("status") ?? "",
        source: params.get("source") ?? "",
        company: params.get("company") ?? "",
        fit: params.get("fit") ?? "",
        unseen: params.get("unseen") === "1" || params.get("unseen") === "true",
        limit: Number(params.get("limit")) || 50,
        offset: Number(params.get("offset")) || 0,
      }),
    );
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const { job, created } = upsertJob(input);
    publishChange("job", job.id);
    return json({ job }, { status: created ? 201 : 200 });
  });
}
