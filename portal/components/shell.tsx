"use client";

import { usePathname } from "next/navigation";
import * as React from "react";

const PAGE_TITLES: Record<string, string> = {
  "/jobs": "Jobs",
  "/job-finder": "Emails",
  "/automation": "Automation",
  "/chat": "Chat",
  "/automation/whatsapp": "WhatsApp",
  "/automation/linkedin": "LinkedIn",
  "/automation/runs": "Runs",
  "/automation/runs/emails": "Emails",
  "/whatsapp/messages": "Messages",
  "/runs": "Runs",
  "/companies": "Companies",
  "/profile": "Profile",
  "/settings": "Settings",
};

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const base = `/${pathname.split("/")[1] ?? ""}`;
  const title =
    PAGE_TITLES[pathname] ??
    (pathname.startsWith("/automation/runs/") && !pathname.startsWith("/automation/runs/emails") ? PAGE_TITLES["/automation/runs"] : undefined) ??
    (pathname.startsWith("/runs/") ? PAGE_TITLES["/runs"] : undefined) ??
    (pathname.startsWith("/jobs/") ? PAGE_TITLES["/jobs"] : undefined) ??
    (pathname.startsWith("/companies/") ? PAGE_TITLES["/companies"] : undefined) ??
    (pathname.startsWith("/settings/") ? PAGE_TITLES["/settings"] : undefined) ??
    PAGE_TITLES[base] ??
    "Job Automate";

  return (
    <div className="flex min-h-dvh min-w-0 flex-col">
      <header className="shell-header sticky top-0 z-30 bg-background">
        <div className="px-4 pt-7 pb-4 sm:px-8 lg:px-10">
          <h1 className="text-display leading-none">{title}</h1>
        </div>
      </header>
      <main className="min-w-0 flex-1 px-4 pt-2 pb-28 sm:px-8 lg:px-10">{children}</main>
    </div>
  );
}
