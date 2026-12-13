import Link from "next/link";
import { ArrowRight, Linkedin, MessageCircle } from "lucide-react";
import type { LinkedInSearch } from "@/components/linkedin-settings";

interface WhatsAppPrefs {
  channels: string[];
  filters: string[];
  remoteOnly: boolean;
  linksOnly: boolean;
  sinceDays: number;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
}

export function AutomationSettings({
  whatsapp,
  search,
  channels,
}: {
  whatsapp: WhatsAppPrefs;
  search: LinkedInSearch;
  channels: string[];
}) {
  const whatsappFilters =
    [whatsapp.remoteOnly && "remote only", whatsapp.linksOnly && "links only"].filter(Boolean).join(", ") || "none";

  const cards = [
    {
      href: "/automation/linkedin",
      id: "settings-linkedin",
      title: "LinkedIn",
      icon: Linkedin,
      rows: [
        { label: "Keywords", value: search.keywords?.length ? search.keywords.join(", ") : "None yet" },
        { label: "Negatives", value: search.excludeWords?.length ? search.excludeWords.join(", ") : "None" },
        { label: "Location", value: search.location || "Any" },
        { label: "Date posted", value: search.datePosted ?? "7d" },
      ],
    },
    {
      href: "/automation/whatsapp",
      id: "settings-whatsapp",
      title: "WhatsApp",
      icon: MessageCircle,
      rows: [
        { label: "Channels", value: whatsapp.channels.length ? whatsapp.channels.join(", ") : "All channels" },
        { label: "Keywords", value: whatsapp.filters.length ? whatsapp.filters.join(", ") : "Any hiring word or link" },
        { label: "Read back", value: whatsapp.sinceDays > 0 ? `${whatsapp.sinceDays} days` : "Visible only" },
        { label: "Filters", value: whatsappFilters },
      ],
    },
  ];

  return (
    <div className="space-y-3">
      <p className="rounded-2xl bg-secondary px-5 py-3 text-label text-muted-foreground">
        These are the saved values each source uses. Change them on the source page: its Filters button is the only
        place to edit them.
      </p>

      <div className="grid gap-3 lg:grid-cols-2">
        {cards.map(({ href, id, title, icon: Icon, rows }) => (
          <section key={href} aria-labelledby={id} className="min-w-0 rounded-2xl bg-card px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id={id} className="flex items-center gap-2 text-title font-semibold">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                {title}
              </h2>
              <Link
                href={href}
                className="inline-flex items-center gap-1 text-caption font-medium text-primary"
              >
                Edit filters
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-1.5 text-label sm:grid-cols-2">
              {rows.map((row) => (
                <Row key={row.label} label={row.label} value={row.value} />
              ))}
            </dl>
            {title === "WhatsApp" && channels.length > 0 && (
              <p className="mt-2 text-caption text-muted-foreground">
                {channels.length} channel names known from earlier reads.
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
