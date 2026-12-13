import { readWhatsApp } from "@/lib/server/whatsapp";
import { listRuns } from "@/lib/server/runs";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => {
    const store = readWhatsApp();
    const runs = listRuns({ mode: "whatsapp", limit: 1 });
    return json({ ...store, lastRun: runs[0] ?? null });
  });
}
