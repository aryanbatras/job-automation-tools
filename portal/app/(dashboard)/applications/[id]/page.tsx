import { notFound, redirect } from "next/navigation";
import { findJobByApplicationId } from "@/lib/server/jobs";

export const dynamic = "force-dynamic";

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = findJobByApplicationId(id);
  if (!job) notFound();
  redirect(`/jobs/${job.id}`);
}
