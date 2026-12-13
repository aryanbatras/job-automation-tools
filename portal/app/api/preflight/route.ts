import { runPreflight } from "@/lib/server/preflight";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(async () => json(await runPreflight()));
}
