import { redirect } from "next/navigation";
import { DEFAULT_CHAT_MODEL, readChat } from "@/lib/server/chat";
import { ChatBox } from "@/components/chat-box";
import { AiRunPanel } from "@/components/ai-run-panel";
import { readUiMode } from "@/lib/server/ui-mode";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const mode = await readUiMode();
  if (mode === "manual") redirect("/automation");
  const chat = readChat();
  return (
    <div className="chat-streak chat-shell rounded-3xl px-3 pb-4 pt-4 sm:px-5">
      <ChatBox
        initialMessages={chat.messages.map(({ id, role, text, at, error }) => ({ id, role, text, at, error }))}
        initialModel={chat.model ?? DEFAULT_CHAT_MODEL}
        initialTools={chat.tools}
        initialSkills={chat.skills}
        sessionId={chat.sessionId}
        runPanel={<AiRunPanel />}
      />
    </div>
  );
}
