import { addProvider, readChat, resetChat, sendChat, stopChat, updateChatSettings } from "@/lib/server/chat";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => {
    const chat = readChat();
    return json({ chat });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    if (input.stop === true) return json({ chat: stopChat() });
    if (input.reset === true) return json({ chat: resetChat() });
    if (input.provider && typeof input.provider === "object") {
      const provider = input.provider as Record<string, unknown>;
      const providers = addProvider({
        name: String(provider.name ?? ""),
        baseUrl: String(provider.baseUrl ?? ""),
        apiKey: String(provider.apiKey ?? ""),
        models: String(provider.models ?? ""),
      });
      return json({ providers });
    }
    if (input.settings && typeof input.settings === "object") {
      const settings = input.settings as Record<string, unknown>;
      return json({
        chat: updateChatSettings({
          ...(settings.model === undefined ? {} : { model: String(settings.model) }),
          ...(typeof settings.tools === "boolean" ? { tools: settings.tools } : {}),
          ...(typeof settings.skills === "boolean" ? { skills: settings.skills } : {}),
        }),
      });
    }
    const chat = await sendChat({
      message: String(input.message ?? ""),
      model: input.model == null ? null : String(input.model),
      ...(typeof input.tools === "boolean" ? { tools: input.tools } : {}),
      ...(typeof input.skills === "boolean" ? { skills: input.skills } : {}),
    });
    return json({ chat });
  });
}
