import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// One address per run. This old path only forwards.
export default async function RunRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/automation/runs/${encodeURIComponent(id)}`);
}
