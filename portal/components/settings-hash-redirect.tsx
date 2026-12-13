"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

const HASHES: Record<string, string> = {
  engine: "/settings/engine",
  email: "/settings/email",
  mcp: "/settings/mcp",
  phone: "/settings/phone",
  system: "/settings/system",
  policies: "/settings/policies",
};

export function SettingsHashRedirect() {
  const router = useRouter();
  React.useEffect(() => {
    const target = HASHES[window.location.hash.slice(1)];
    if (target) router.replace(target);
  }, [router]);
  return null;
}
