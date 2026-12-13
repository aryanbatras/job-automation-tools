import { enqueueEmailSend, kickEmailQueue, listEmailQueue } from "@/lib/server/email-queue";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => {
    kickEmailQueue();
    return json({ items: listEmailQueue() });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const item = enqueueEmailSend(String(input.draftId ?? ""));
    return json({ item }, { status: 202 });
  });
}
