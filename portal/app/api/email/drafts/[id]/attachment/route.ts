import fs from "node:fs";
import path from "node:path";
import { updateEmailDraft } from "@/lib/server/email";
import { publishChange } from "@/lib/server/events";
import { handle, json } from "@/lib/server/route";
import { dataPath, StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new StoreError(400, "multipart_required");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new StoreError(400, "file_required");
    if (file.size <= 0) throw new StoreError(422, "file_empty");
    if (file.size > MAX_BYTES) throw new StoreError(413, "file_too_large", { max: MAX_BYTES });
    const name = path.basename(file.name || "attachment.pdf").replace(/[^A-Za-z0-9._ -]+/g, "-").slice(0, 120);
    if (!name || name.startsWith(".")) throw new StoreError(422, "invalid_filename");
    const dir = dataPath("attachments");
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${id.replace(/[^A-Za-z0-9-]/g, "")}-${name}`);
    fs.writeFileSync(target, Buffer.from(await file.arrayBuffer()), { mode: 0o600 });
    const draft = updateEmailDraft(id, { attachment: target });
    publishChange("email", id);
    return json({ draft });
  });
}
