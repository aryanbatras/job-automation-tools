import { deleteJob, getJob, patchJob } from "@/lib/server/jobs";
import { getApplication } from "@/lib/server/applications";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const job = getJob(id);
    let application = null;
    if (job.applicationId) {
      try {
        application = getApplication(job.applicationId);
      } catch {
        application = null;
      }
    }
    return json({ job, application });
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const job = patchJob(id, await body(request));
    publishChange("job", id);
    return json({ job });
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const result = deleteJob(id);
    publishChange("job", id);
    return json(result);
  });
}
