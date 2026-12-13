import { deleteCompany, getCompany, patchCompany } from "@/lib/server/companies";
import { jobsForCompany } from "@/lib/server/jobs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const company = getCompany(id);
    return json({ company, jobs: jobsForCompany(id) });
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const company = patchCompany(id, await body(request));
    publishChange("company", id);
    return json({ company });
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const result = deleteCompany(id);
    publishChange("company", id);
    return json(result);
  });
}
