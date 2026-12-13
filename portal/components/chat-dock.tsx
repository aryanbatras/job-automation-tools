"use client";

import * as React from "react";
import Link from "next/link";
import { Briefcase, Building2, Settings, User, Workflow, X } from "lucide-react";
import { ChatBox } from "@/components/chat-box";
import { AiRunPanel } from "@/components/ai-run-panel";
import { SidebarThemeToggle } from "@/components/theme";
import { apiGet } from "@/lib/client/api";

interface ChatSnapshot {
  sessionId: string | null;
  model: string | null;
  tools: boolean;
  skills: boolean;
  messages: { id: string; role: "user" | "assistant"; text: string; at: string; error?: boolean }[];
}

const DESTINATIONS = [
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/automation", label: "Automation", icon: Workflow },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function ChatDock({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [chat, setChat] = React.useState<ChatSnapshot | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    void apiGet<{ chat: ChatSnapshot }>("/api/chat")
      .then((body) => {
        if (active) setChat(body.chat);
      })
      .catch(() => {
        // The chat card still links to the full page.
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="dock-sheet-wrap lg:hidden" role="dialog" aria-modal="true" aria-label="Chat">
      <button
        type="button"
        className="absolute inset-0 bg-black/60"
        aria-label="Close chat"
        tabIndex={-1}
        onClick={onClose}
      />
      <div className="chat-streak dock-sheet dock-sheet-panel rise">
        <div className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-2">
          <span className="mx-auto h-1 w-10 rounded-full bg-white/25" aria-hidden="true" />
          <Link
            href="/chat"
            onClick={onClose}
            className="absolute left-4 top-3 text-caption font-medium text-white/80 hover:text-white"
          >
            Full page
          </Link>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="absolute right-3 top-2 grid size-9 place-items-center rounded-full bg-white/10 text-white/80"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3">
          {chat ? (
            <ChatBox
              compact
              initialMessages={chat.messages}
              initialModel={chat.model ?? "opencode/deepseek-v4.1-flash-free"}
              initialTools={chat.tools}
              initialSkills={chat.skills}
              sessionId={chat.sessionId}
              runPanel={<AiRunPanel compact />}
            />
          ) : (
            <p className="px-2 py-8 text-center text-label text-white/60">Loading chat…</p>
          )}
        </div>

        <details className="shrink-0 px-4 pt-2">
          <summary className="cursor-pointer text-caption font-medium text-white/60">Go to</summary>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {DESTINATIONS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onClose}
                  className="dock-card flex flex-col items-center gap-1.5 rounded-2xl bg-black/35 px-2 py-3 text-caption text-white/85 backdrop-blur hover:bg-black/50"
                >
                  <Icon className="size-5" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>

        <div className="mt-1 flex shrink-0 justify-center px-4">
          <SidebarThemeToggle />
        </div>
      </div>
    </div>
  );
}
