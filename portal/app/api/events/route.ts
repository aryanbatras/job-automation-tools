import { sseResponse, subscribeChanges } from "@/lib/server/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return sseResponse((send) => subscribeChanges((change) => send("change", change)));
}
