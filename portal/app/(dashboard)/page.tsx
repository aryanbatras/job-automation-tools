import { redirect } from "next/navigation";
import { readUiMode } from "@/lib/server/ui-mode";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Each mode has one home. Manual mode starts at Automation, never the chat.
  const mode = await readUiMode();
  redirect(mode === "manual" ? "/automation" : "/chat");
}
