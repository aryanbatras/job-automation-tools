import { answerGaps } from "@/lib/server/answers";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json(answerGaps()));
}
