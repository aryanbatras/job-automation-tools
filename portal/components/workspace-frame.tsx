"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Briefcase,
  Building2,
  MessageSquareText,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  User,
  Workflow,
} from "lucide-react";
import * as React from "react";
import { ChatDock } from "@/components/chat-dock";
import { Logo } from "@/components/logo";
import { ModeSwitch, useUiMode } from "@/components/mode-switch";
import { ZenRestore, ZenToggle } from "@/components/zen-toggle";
import { SidebarThemeToggle } from "@/components/theme";
import { NavigationLabel } from "@/components/navigation-label";

interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

const NAV_LINKS: NavLink[] = [
  { href: "/chat", label: "Chat", icon: MessageSquareText },
  { href: "/automation", label: "Automation", icon: Workflow },
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Sidebar({
  expanded,
  onToggle,
  onNavigate,
  toggleRef,
}: {
  expanded: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  toggleRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const pathname = usePathname();
  const mode = useUiMode();
  const links = mode === "ai" ? NAV_LINKS : NAV_LINKS.filter((link) => link.href !== "/chat");

  return (
    <aside className="workspace-sidebar" aria-label="Workspace">
      <div className="flex h-14 min-w-0 shrink-0 items-center gap-2 px-2">
        <button
          ref={toggleRef}
          type="button"
          onClick={onToggle}
          aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
          aria-expanded={expanded}
          aria-controls="workspace-navigation"
          className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          {expanded ? (
            <PanelLeftClose className="size-5" aria-hidden="true" />
          ) : (
            <PanelLeftOpen className="size-5" aria-hidden="true" />
          )}
        </button>
        <Link href="/chat" onNavigate={onNavigate} inert={!expanded} className="workspace-sidebar-label truncate">
          <Logo />
        </Link>
      </div>

      <nav
        id="workspace-navigation"
        aria-label="Primary"
        inert={!expanded}
        className="workspace-sidebar-label min-h-0 flex-1 overflow-y-auto px-2 pb-3"
      >
        <ul className="space-y-0.5">
          {links.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  onNavigate={onNavigate}
                  className="workspace-nav-link flex items-center gap-2.5"
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <NavigationLabel>{label}</NavigationLabel>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mt-auto shrink-0 space-y-1 px-2 py-2">
        <ModeSwitch className="w-full justify-start" labels={expanded} />
        <ZenToggle className="w-full justify-start" />
        <SidebarThemeToggle />
      </div>
    </aside>
  );
}

function DockButton({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: typeof Briefcase;
  active: boolean;
}) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className="dock-item">
      <Icon className="size-6" aria-hidden="true" />
      <span className="text-[11px] leading-none">{label}</span>
    </Link>
  );
}

function MobileDock({ onChat }: { onChat: () => void }) {
  const pathname = usePathname();
  const mode = useUiMode();

  if (mode === "manual") {
    return (
      <nav className="mobile-dock lg:hidden" aria-label="Primary">
        <DockButton href="/automation" label="Automation" icon={Workflow} active={isActive(pathname, "/automation")} />
        <DockButton href="/jobs" label="Jobs" icon={Briefcase} active={isActive(pathname, "/jobs")} />
        <DockButton href="/whatsapp" label="WhatsApp" icon={MessageCircle} active={isActive(pathname, "/whatsapp")} />
        <DockButton href="/companies" label="Companies" icon={Building2} active={isActive(pathname, "/companies")} />
        <DockButton href="/profile" label="Profile" icon={User} active={isActive(pathname, "/profile")} />
        <DockButton href="/settings" label="Settings" icon={Settings} active={isActive(pathname, "/settings")} />
      </nav>
    );
  }

  return (
    <nav className="mobile-dock lg:hidden" aria-label="Primary">
      <DockButton href="/jobs" label="Jobs" icon={Briefcase} active={isActive(pathname, "/jobs")} />
      <DockButton href="/automation" label="Automation" icon={Workflow} active={isActive(pathname, "/automation")} />
      <button type="button" onClick={onChat} aria-label="Open chat" aria-haspopup="dialog" className="dock-notch">
        <MessageSquareText className="size-6" aria-hidden="true" />
      </button>
      <DockButton href="/companies" label="Companies" icon={Building2} active={isActive(pathname, "/companies")} />
      <DockButton href="/profile" label="Profile" icon={User} active={isActive(pathname, "/profile")} />
      <DockButton href="/settings" label="Settings" icon={Settings} active={isActive(pathname, "/settings")} />
    </nav>
  );
}

const compactSidebar = "(max-width: 1023px)";
function subscribeToSidebarWidth(callback: () => void) {
  const media = window.matchMedia(compactSidebar);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function WorkspaceFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const compact = React.useSyncExternalStore(
    subscribeToSidebarWidth,
    () => window.matchMedia(compactSidebar).matches,
    () => false,
  );
  const [collapsed, setCollapsed] = React.useState(false);
  const [dockOpen, setDockOpen] = React.useState(false);
  const mode = useUiMode();
  const toggleRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    setDockOpen(false);
  }, [pathname]);

  return (
    <div className="workspace-frame" data-sidebar-collapsed={collapsed}>
      <div className="workspace-sidebar-slot">
        <Sidebar
          expanded={!collapsed}
          onToggle={() => setCollapsed((value) => !value)}
          onNavigate={() => {}}
          toggleRef={toggleRef}
        />
      </div>
      <div className="workspace-content">{children}</div>
      <MobileDock onChat={() => setDockOpen(true)} />
      <div className="shell-top-controls fixed right-3 top-3 z-40 flex items-center gap-1.5 lg:hidden">
        <ModeSwitch labels={false} />
        <ZenToggle className="size-9 justify-center px-0" />
      </div>
      <ZenRestore />
      {mode === "ai" && <ChatDock open={dockOpen && compact} onClose={() => setDockOpen(false)} />}
    </div>
  );
}
