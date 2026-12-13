"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { href: "/settings", label: "Overview" },
  { href: "/settings/engine", label: "Engine" },
  { href: "/settings/automation", label: "Automation" },
  { href: "/settings/email", label: "Email" },
  { href: "/settings/mcp", label: "MCP" },
  { href: "/settings/phone", label: "Phone access" },
  { href: "/settings/system", label: "System" },
  { href: "/settings/policies", label: "Site policies" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings sections" className="flex gap-1.5 overflow-x-auto pb-1">
      {SECTIONS.map((section) => {
        const active = pathname === section.href;
        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={active ? "page" : undefined}
            className="shrink-0 rounded-full px-3 py-1.5 text-label text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
