import path from "node:path";
import { localDir, readJson } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export default function SettingsPoliciesPage() {
  const policies = readJson<Record<string, unknown>>(path.join(localDir, "site-policies.json"), {});
  return (
    <section aria-labelledby="settings-policies" className="space-y-3">
      <h2 id="settings-policies" className="text-title font-semibold">
        Site policies
      </h2>
      <div className="rounded-2xl bg-card px-5 py-4">
        <ul className="space-y-1.5 text-label">
          <li>LinkedIn: stop-only on any CAPTCHA or login challenge. Never solve or retry.</li>
          <li>Unknown domain: stop. Only reviewed Wellfound, Ashby, Google Forms, and enabled generic workflows run.</li>
          <li>Generic company submit: fresh per-application approval, always.</li>
        </ul>
        {Object.keys(policies).length > 0 && (
          <pre className="mt-3 overflow-x-auto rounded-xl bg-secondary px-4 py-3 font-mono text-caption">
            {JSON.stringify(policies, null, 2)}
          </pre>
        )}
      </div>
    </section>
  );
}
