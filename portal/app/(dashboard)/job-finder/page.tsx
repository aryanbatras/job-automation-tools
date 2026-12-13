import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// The emails page lives under Automation. This old path only forwards.
export default function JobFinderRedirect() {
  redirect("/automation/runs/emails");
}
