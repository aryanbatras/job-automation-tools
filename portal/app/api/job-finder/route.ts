import { finderReport } from "@/lib/server/job-finder";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json(finderReport()));
}
