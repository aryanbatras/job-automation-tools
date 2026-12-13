import { doctor } from "@/lib/server/system";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(async () => json(await doctor()));
}

export const POST = GET;
