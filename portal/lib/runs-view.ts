/**
 * A run belongs to one source. LinkedIn and WhatsApp each own their runs, so
 * a run is always shown inside the source that started it.
 */
export type RunChannel = "linkedin" | "whatsapp" | "other";

const LINKEDIN_MODES = new Set(["scrape", "posts", "review", "auto", "submit", "verify", "generic"]);

export function channelOf(mode: string): RunChannel {
  if (mode === "whatsapp") return "whatsapp";
  if (LINKEDIN_MODES.has(mode)) return "linkedin";
  return "other";
}

const TITLES: Record<string, string> = {
  scrape: "Job search",
  posts: "Posts read",
  review: "AI review",
  auto: "Auto apply",
  submit: "Submit",
  verify: "Verify",
  generic: "Application",
  whatsapp: "Channel read",
  profile: "Profile",
  tracker: "Tracker",
  "email-send": "Email send",
};

export function runTitle(mode: string): string {
  return TITLES[mode] ?? mode.replaceAll("-", " ");
}

export interface RunGroup<T> {
  label: string;
  runs: T[];
}

const BUCKETS: { label: string; max: number }[] = [
  { label: "Today", max: 1 },
  { label: "Yesterday", max: 2 },
  { label: "Last 7 days", max: 7 },
  { label: "Last 15 days", max: 15 },
  { label: "Last 30 days", max: 30 },
  { label: "Last 90 days", max: 90 },
  { label: "Last 180 days", max: 180 },
  { label: "Last 365 days", max: 365 },
  { label: "Last 5 years", max: 1825 },
  { label: "Older", max: Number.POSITIVE_INFINITY },
];

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * Runs grouped by when they ran, newest first. A group with no run is left
 * out, so the list never shows an empty heading.
 */
export function groupRunsByDate<T extends { createdAt: string }>(runs: T[], now: Date = new Date()): RunGroup<T>[] {
  const groups = new Map<string, T[]>();
  const today = startOfDay(now);
  for (const run of runs) {
    const date = new Date(run.createdAt);
    const days = Number.isNaN(date.getTime())
      ? Number.POSITIVE_INFINITY
      : Math.round((today - startOfDay(date)) / 86_400_000);
    const bucket = BUCKETS.find((item) => days < item.max) ?? BUCKETS[BUCKETS.length - 1];
    groups.set(bucket.label, [...(groups.get(bucket.label) ?? []), run]);
  }
  return BUCKETS.filter((bucket) => groups.has(bucket.label)).map((bucket) => ({
    label: bucket.label,
    runs: groups.get(bucket.label) ?? [],
  }));
}
