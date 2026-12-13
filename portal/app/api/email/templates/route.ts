import { createEmailTemplate, listEmailTemplates } from "@/lib/server/email-templates";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json({ templates: listEmailTemplates() }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const template = createEmailTemplate(await body(request));
    publishChange("email", template.id);
    return json({ template }, { status: 201 });
  });
}
