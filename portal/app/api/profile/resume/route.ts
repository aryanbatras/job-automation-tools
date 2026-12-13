import { extractResume, readResumeDraft } from "@/lib/server/resume";
import { handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";
import { publishChange } from "@/lib/server/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => {
    const draft = readResumeDraft();
    if (!draft) throw new StoreError(404, "resume_draft_missing");
    return json({
      format: draft.format,
      sourceName: draft.sourceName,
      sourcePath: draft.sourcePath ?? null,
      extractedAt: draft.extractedAt,
      characters: draft.characterCount,
      text: draft.text,
    });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new StoreError(400, "multipart_required");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new StoreError(400, "file_required");
    const bytes = Buffer.from(await file.arrayBuffer());
    const result = await extractResume(file.name, bytes);
    publishChange("profile", "resume");
    return json(result);
  });
}
