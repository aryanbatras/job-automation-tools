import { addAnswer, listAnswers } from "@/lib/server/answers";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json({ entries: listAnswers() }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const entry = addAnswer(await body(request));
    publishChange("profile", entry.id);
    return json({ entry }, { status: 201 });
  });
}
