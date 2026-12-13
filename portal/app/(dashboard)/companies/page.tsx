import Link from "next/link";
import { Building2 } from "lucide-react";
import { companySummaries } from "@/lib/server/jobs";
import { listCompanies } from "@/lib/server/companies";

export const dynamic = "force-dynamic";

export default async function CompaniesPage() {
  const companies = companySummaries();
  // A stored record opens by id. A company parsed from jobs opens by name.
  const records = new Map(listCompanies().map((company) => [company.name.toLowerCase(), company.id]));
  const hrefFor = (name: string) => `/companies/${encodeURIComponent(records.get(name.toLowerCase()) ?? name)}`;

  return (
    <div className="space-y-6">
      {companies.length === 0 ? (
        <div className="rounded-2xl bg-card px-5 py-8">
          <Building2 className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-title font-semibold">No companies yet</p>
          <Link href="/jobs" className="mt-4 inline-block text-label font-medium text-primary">
            Go to Jobs
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl">
          <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem] gap-2 px-4 py-2 text-caption text-muted-foreground">
            <span>Company</span>
            <span className="text-right">Open</span>
            <span className="text-right">Applied</span>
          </div>
          <ul>
            {companies.map((company) => (
              <li key={company.name}>
                <Link
                  href={hrefFor(company.name)}
                  className="grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem] items-center gap-2 rounded-2xl px-4 py-3 hover:bg-card"
                >
                  <span className="min-w-0 truncate text-body font-medium">{company.name}</span>
                  <span className="text-right text-label tabular-nums">{company.open || 0}</span>
                  <span className="text-right text-label tabular-nums">{company.applied || 0}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
