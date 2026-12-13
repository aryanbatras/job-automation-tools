import { dataDir } from "@/lib/server/store";
import { json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return json({ ok: true, app: "job-automate", version: "0.1.0", pid: process.pid, dataDir, time: Date.now() });
}
