import { listCompanies, upsertCompany } from "@/lib/server/companies";
import { jobCountsForCompany } from "@/lib/server/jobs";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() =>
    json({
      items: listCompanies().map((company) => ({
        ...company,
        jobs: jobCountsForCompany(company.id),
      })),
    }),
  );
}

export async function POST(request: Request) {
  return handle(async () => {
    const { company, created } = upsertCompany(await body(request));
    publishChange("company", company.id);
    return json({ company }, { status: created ? 201 : 200 });
  });
}
