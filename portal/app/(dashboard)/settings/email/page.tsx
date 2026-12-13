import { listEmailQueue } from "@/lib/server/email-queue";
import { listEmailTemplates } from "@/lib/server/email-templates";
import { publicEmailConfig, resumeAttachment } from "@/lib/server/email";
import { EmailSettings } from "@/components/email-settings";

export const dynamic = "force-dynamic";

export default function SettingsEmailPage() {
  return (
    <section aria-labelledby="settings-email" className="space-y-3">
      <h2 id="settings-email" className="text-title font-semibold">
        Email
      </h2>
      <EmailSettings
        initial={publicEmailConfig()}
        templates={listEmailTemplates()}
        resume={resumeAttachment()}
        queue={listEmailQueue()}
      />
    </section>
  );
}
