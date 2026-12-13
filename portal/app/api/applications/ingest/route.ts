import { appendApplications } from "@/lib/server/applications";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const records = Array.isArray(input.records) ? input.records : Array.isArray(input) ? input : null;
    if (!records) throw new StoreError(400, "records_required");
    if (records.length > 200) throw new StoreError(413, "too_many_records");
    const added = appendApplications(records as Record<string, unknown>[]);
    for (const record of added) publishChange("application", record.id);
    return json({ added }, { status: added.length > 0 ? 201 : 200 });
  });
}
