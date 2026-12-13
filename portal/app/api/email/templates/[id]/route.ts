import { deleteEmailTemplate, updateEmailTemplate } from "@/lib/server/email-templates";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const template = updateEmailTemplate(id, await body(request));
    publishChange("email", id);
    return json({ template });
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const template = deleteEmailTemplate(id);
    publishChange("email", id);
    return json({ removed: template.id });
  });
}
