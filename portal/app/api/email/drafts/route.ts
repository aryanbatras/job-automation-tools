import { createEmailDraft, listEmailDrafts } from "@/lib/server/email";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json({ drafts: listEmailDrafts() }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const draft = createEmailDraft(await body(request));
    publishChange("email", draft.id);
    return json({ draft }, { status: 201 });
  });
}
