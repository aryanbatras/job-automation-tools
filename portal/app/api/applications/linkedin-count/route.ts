import { linkedinCountView, recordLinkedInCount } from "@/lib/server/linkedin-count";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json(linkedinCountView()));
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    return json({ snapshot: recordLinkedInCount(input), view: linkedinCountView() }, { status: 201 });
  });
}
