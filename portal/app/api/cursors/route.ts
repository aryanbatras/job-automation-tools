import { listCursors } from "@/lib/server/cursors";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json({ items: listCursors() }));
}
