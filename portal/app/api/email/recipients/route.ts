import { resumeAttachment, scrapeJobEmails } from "@/lib/server/email";
import { getJob } from "@/lib/server/jobs";
import { handle, json, query } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle(() => {
    const job = getJob(String(query(request).get("jobId") ?? ""));
    return json({ recipients: scrapeJobEmails(job), resume: resumeAttachment() });
  });
}
