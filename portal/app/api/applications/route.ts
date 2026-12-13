import { applicationMetrics, readApplications } from "@/lib/server/applications";
import { appliedUnder24h } from "@/lib/server/tracker";
import { handle, json, query } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle(() => {
    const params = query(request);
    const result = params.get("result") ?? "";
    const source = params.get("source") ?? "";
    const needle = (params.get("q") ?? "").trim().toLowerCase();
    const limit = Math.min(Math.max(Number(params.get("limit")) || 50, 1), 200);
    const all = readApplications();
    const items = all
      .filter((record) => (!result || record.result === result) && (!source || record.source === source))
      .filter((record) =>
        !needle
          ? true
          : [record.job, record.company, record.location, record.reason].join(" ").toLowerCase().includes(needle),
      )
      .slice(0, limit);
    return json({
      items,
      metrics: applicationMetrics(all),
      tracker: { appliedUnder24h: appliedUnder24h() },
    });
  });
}
