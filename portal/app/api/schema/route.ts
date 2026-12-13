import { openApiDocument } from "@/lib/server/schema";
import { json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return json(openApiDocument());
}
