import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// One address for runs. This old path only forwards.
export default function RunsRedirect() {
  redirect("/automation/runs");
}
