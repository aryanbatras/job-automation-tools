import path from "node:path";
import { advanceCursor, cursorKey } from "./cursors";
import { localDir, dataPath, isoNow, readJson, root, StoreError, text, writeJsonAtomic, writeTextAtomic } from "./store";

/**
 * The Job Finder reads recruiter posts, extracts one email per post, and keeps
 * only the posts that pass the timeline and exclusion rules. Every drop keeps
 * its reason, so the page can show why a post was not used.
 */
export interface FinderPost {
  id?: string;
  url: string;
  author: string;
  ageText?: string;
  ageDays: number | null;
  text: string;
}

export interface FinderRow {
  email: string;
  roles: string[];
  postUrl: string;
  author: string;
  ageDays: number | null;
  verdict: "keep" | "drop";
  reasons: string[];
  keyword: string;
  firstSeenAt: string;
  queuedAt: string | null;
  draftId: string | null;
}

interface FinderStore {
  version: 1;
  updatedAt: string;
  lastRunAt: string | null;
  lastRunId: string | null;
  lastKeywords: string[];
  lastRun: { keyword: string; posts: number; kept: number }[];
  rows: FinderRow[];
}

const file = () => dataPath("job-finder.json");
const EMPTY: FinderStore = {
  version: 1,
  updatedAt: new Date(0).toISOString(),
  lastRunAt: null,
  lastRunId: null,
  lastKeywords: [],
  lastRun: [],
  rows: [],
};

const MAX_ROWS = 2000;
const MAX_TEXT = 4000;
const BLOCKED_EMAIL =
  /^(?:no-?reply|donotreply|notifications?|support|admin|info|hello|contact)@|@(?:example|test|domain|yourdomain|company|email)\.[a-z]{2,}$|@(?:linkedin|licdn)\.com$/i;

const ROLE_TABLE: [string, string][] = [
  ["react", "React"],
  ["frontend", "Frontend"],
  ["front-end", "Frontend"],
  ["front end", "Frontend"],
  ["full stack", "Full stack"],
  ["fullstack", "Full stack"],
  ["full-stack", "Full stack"],
  ["node", "Node"],
  ["node.js", "Node"],
  ["backend", "Backend"],
  ["back-end", "Backend"],
  ["python", "Python"],
  ["java", "Java"],
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["android", "Android"],
  ["flutter", "Flutter"],
  ["devops", "DevOps"],
  ["data engineer", "Data"],
  ["machine learning", "AI/ML"],
  ["ai engineer", "AI/ML"],
  ["llm", "AI/ML"],
  ["remote", "Remote"],
];

export const DEFAULT_EXCLUDE = [
  "senior",
  "staff",
  "principal",
  "5+ years",
  "8+ years",
  "onsite",
  "on-site",
  "unpaid",
  "commission only",
];

/** Plain addresses and the "name [at] domain [dot] com" form. */
export function extractEmails(input: string): string[] {
  const normalized = String(input ?? "")
    .replace(/mailto:([^"'\s>]+)/gi, "$1")
    .replace(/\s*[[(]\s*at\s*[\])]\s*/gi, "@")
    .replace(/\s*[[(]\s*dot\s*[\])]\s*/gi, ".")
    .replace(/\s+at\s+([A-Za-z0-9-]+)\s+dot\s+([A-Za-z]{2,})/gi, "@$1.$2")
    .replace(/%40/gi, "@");
  const found = new Set<string>();
  for (const match of normalized.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const email = match[0].replace(/[.,;:)\]]+$/, "").toLowerCase();
    if (email.length > 254 || BLOCKED_EMAIL.test(email)) continue;
    found.add(email);
  }
  return [...found];
}

export function extractRoles(input: string, keywords: string[] = []): string[] {
  const value = String(input ?? "");
  const lower = value.toLowerCase();
  const roles: string[] = [];
  for (const [term, label] of ROLE_TABLE) {
    if (lower.includes(term) && !roles.includes(label)) roles.push(label);
  }
  for (const keyword of keywords) {
    const term = String(keyword ?? "").trim().toLowerCase();
    if (!term || !lower.includes(term)) continue;
    const label = term.replace(/\b\w/g, (letter) => letter.toUpperCase());
    if (!roles.includes(label)) roles.push(label);
  }
  const explicit = value.match(/^\s*(?:role|hiring|position)\s*[:\-]\s*(.+)$/im)?.[1];
  if (explicit) {
    const role = explicit.replace(/\s+/g, " ").replace(/[.;,]+$/, "").trim().slice(0, 90);
    if (role) roles.unshift(role);
  }
  return [...new Set(roles)].slice(0, 8);
}

export interface ClassifyOptions {
  keyword?: string;
  sinceDays?: number;
  keywords?: string[];
  excludeWords?: string[];
}

/** One post to zero or more email rows, with the reason for every drop. */
export function classifyPost(
  post: FinderPost,
  options: ClassifyOptions = {},
): Omit<FinderRow, "firstSeenAt" | "queuedAt" | "draftId">[] {
  const sinceDays = Number.isFinite(Number(options.sinceDays)) ? Number(options.sinceDays) : 7;
  // The chosen negatives add to the standing ones. Neither list is optional.
  const excludeWords = [...DEFAULT_EXCLUDE, ...(options.excludeWords ?? [])]
    .map((word) => String(word).toLowerCase().trim())
    .filter(Boolean);
  const ageDays = Number.isFinite(Number(post.ageDays)) ? Number(post.ageDays) : null;
  const emails = extractEmails(post.text);
  const roles = extractRoles(post.text, options.keywords);
  const lower = String(post.text ?? "").toLowerCase();
  const base = {
    postUrl: String(post.url ?? ""),
    author: String(post.author ?? "").slice(0, 120),
    ageDays,
    roles,
    keyword: String(options.keyword ?? ""),
  };

  const drops: string[] = [];
  if (ageDays !== null && ageDays > sinceDays) drops.push(`older than ${sinceDays} days`);
  for (const word of excludeWords) {
    if (lower.includes(word)) drops.push(`excluded word: ${word}`);
  }
  if (emails.length === 0) drops.push("no email");

  if (drops.length > 0) {
    return [{ ...base, email: "", verdict: "drop", reasons: drops }];
  }
  return emails.map((email) => ({ ...base, email, verdict: "keep" as const, reasons: [] }));
}

export function readFinderStore(): FinderStore {
  const stored = readJson<FinderStore>(file(), { ...EMPTY });
  return {
    ...EMPTY,
    ...stored,
    rows: Array.isArray(stored.rows) ? stored.rows : [],
    lastRun: Array.isArray(stored.lastRun) ? stored.lastRun : [],
    lastKeywords: Array.isArray(stored.lastKeywords) ? stored.lastKeywords : [],
  };
}

export function readFinderResults(): FinderStore {
  return readFinderStore();
}

export function writeFinderResults(store: FinderStore): FinderStore {
  const next: FinderStore = { ...store, version: 1, updatedAt: isoNow(), rows: store.rows.slice(-MAX_ROWS) };
  writeJsonAtomic(file(), next);
  return next;
}

export const commaList = (rows: FinderRow[]) =>
  rows.filter((row) => row.verdict === "keep" && row.email).map((row) => row.email).join(", ");

/** The email sender run needs a queued email and a template. */
export const canStartEmailRun = (queued: number, templateId: string | null | undefined) =>
  queued > 0 && Boolean(templateId);

export function finderView() {
  const store = readFinderStore();
  const kept = store.rows.filter((row) => row.verdict === "keep");
  const dropped = store.rows.filter((row) => row.verdict === "drop");
  const queued = kept.filter((row) => row.queuedAt);
  return {
    rows: store.rows,
    kept,
    dropped,
    emails: kept.map((row) => row.email),
    commaSeparated: commaList(kept),
    queued: queued.length,
    lastRunAt: store.lastRunAt,
    lastKeywords: store.lastKeywords,
    lastRun: store.lastRun,
  };
}

const slug = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "posts";

/** Save one keyword's posts as a markdown file and return its relative path. */
export function writePostsMarkdown(input: {
  keyword: string;
  posts: FinderPost[];
  limit: number;
  sinceDays: number;
  readAt?: string;
}): string {
  const when = input.readAt ?? isoNow();
  const filePath = path.join(localDir, "posts", `${when.slice(0, 10)}-${slug(input.keyword)}.md`);
  const lines = [
    `# LinkedIn posts: ${input.keyword}`,
    "",
    `- Keyword: ${input.keyword}`,
    `- Read at: ${when}`,
    `- Limit: ${input.limit}`,
    `- Since: ${input.sinceDays} days`,
    `- Posts: ${input.posts.length}`,
    "",
  ];
  input.posts.forEach((post, index) => {
    lines.push(
      `## ${index + 1}. ${post.author || "Unknown author"}`,
      "",
      `- URL: ${post.url}`,
      `- Age: ${post.ageText || `${post.ageDays ?? "?"} days`}`,
      "",
      String(post.text ?? "").slice(0, MAX_TEXT),
      "",
    );
  });
  writeTextAtomic(filePath, lines.join("\n"));
  return path.relative(root, filePath);
}

function mergeRow(existing: FinderRow | undefined, incoming: FinderRow): FinderRow {
  if (!existing) return incoming;
  const roles = [...new Set([...existing.roles, ...incoming.roles])].slice(0, 10);
  const keep = existing.verdict === "keep" || incoming.verdict === "keep";
  return {
    ...(keep ? { ...incoming, verdict: "keep", reasons: [] } : existing),
    roles,
    firstSeenAt: existing.firstSeenAt,
    queuedAt: existing.queuedAt,
    draftId: existing.draftId,
  };
}

export interface RecordPostsInput {
  keyword: string;
  posts: FinderPost[];
  sinceDays?: number;
  limit?: number;
  runId?: string | null;
  excludeWords?: string[];
  keywords?: string[];
}

/** Classify one keyword's posts, merge by email, write the markdown and store. */
export function recordPosts(input: RecordPostsInput) {
  const keyword = text(input.keyword, 200);
  if (!keyword) throw new StoreError(400, "keyword_required");
  const sinceDays = Number.isFinite(Number(input.sinceDays)) ? Math.max(0, Math.min(365, Number(input.sinceDays))) : 7;
  const limit = Number.isFinite(Number(input.limit)) ? Math.max(1, Math.min(100, Number(input.limit))) : 80;
  const posts = (Array.isArray(input.posts) ? input.posts : [])
    .map((post) => ({
      id: text(post.id, 40),
      url: String(post.url ?? "").slice(0, 500),
      author: text(post.author, 120),
      ageText: text(post.ageText, 40),
      ageDays: Number.isFinite(Number(post.ageDays)) ? Number(post.ageDays) : null,
      text: String(post.text ?? "").slice(0, MAX_TEXT),
    }))
    .filter((post) => post.url && post.text);
  if (posts.length === 0) throw new StoreError(422, "posts_required");
  if (posts.length > limit) throw new StoreError(422, "posts_over_limit", { limit });

  const store = readFinderStore();
  const byEmail = new Map(store.rows.filter((row) => row.verdict === "keep").map((row) => [row.email, row]));
  const dropped: FinderRow[] = [];
  const now = isoNow();
  let keptCount = 0;
  for (const post of posts) {
    const rows = classifyPost(post, {
      keyword,
      sinceDays,
      keywords: input.keywords,
      excludeWords: input.excludeWords,
    });
    for (const row of rows) {
      const next: FinderRow = { ...row, firstSeenAt: now, queuedAt: null, draftId: null };
      if (next.verdict === "keep") {
        keptCount += 1;
        byEmail.set(next.email, mergeRow(byEmail.get(next.email), next));
      } else {
        dropped.push(next);
      }
    }
  }
  const kept = [...byEmail.values()];
  store.rows = [...kept, ...dropped].slice(-MAX_ROWS);
  store.lastRunAt = now;
  store.lastRunId = input.runId ?? store.lastRunId;
  store.lastKeywords = [...new Set([keyword, ...store.lastKeywords])].slice(0, 12);
  store.lastRun = [{ keyword, posts: posts.length, kept: keptCount }, ...store.lastRun].slice(0, 20);
  const saved = writeFinderResults(store);
  const markdown = writePostsMarkdown({ keyword, posts, limit, sinceDays, readAt: now });

  // The posts cursor records what this keyword already produced, so a later
  // run does not read the same posts inside 24 hours.
  const exhausted = posts.length < limit;
  advanceCursor({
    key: cursorKey({ source: "linkedin-posts", keyword, filters: [`since-${sinceDays}d`] }),
    source: "linkedin-posts",
    keyword,
    filters: [`since-${sinceDays}d`],
    page: 1,
    seenIds: posts.map((post) => post.id).filter(Boolean),
    lastRunId: input.runId ?? null,
    exhausted,
  });

  return {
    keyword,
    posts: posts.length,
    kept: keptCount,
    emails: commaList(kept),
    markdown,
    lastRunAt: saved.lastRunAt,
    exhausted,
  };
}

/** Mark every kept row with no queue yet as queued for the email sender run. */
export function queueFinderRows(emails?: string[]) {
  const store = readFinderStore();
  const wanted = Array.isArray(emails) && emails.length ? new Set(emails.map((email) => email.toLowerCase())) : null;
  const now = isoNow();
  let queued = 0;
  store.rows = store.rows.map((row) => {
    if (row.verdict !== "keep" || row.queuedAt) return row;
    if (wanted && !wanted.has(row.email)) return row;
    queued += 1;
    return { ...row, queuedAt: now };
  });
  writeFinderResults(store);
  return { queuedNow: queued, ...finderView() };
}

export function queuedFinderRows(): FinderRow[] {
  return readFinderStore().rows.filter((row) => row.verdict === "keep" && row.queuedAt);
}

/** Attach the created draft to its row so the page can show it. */
export function setFinderDraft(email: string, draftId: string) {
  const store = readFinderStore();
  store.rows = store.rows.map((row) =>
    row.email === email.toLowerCase() ? { ...row, draftId } : row,
  );
  writeFinderResults(store);
}

export function finderReport() {
  const view = finderView();
  return {
    rows: view.rows,
    emails: view.emails,
    commaSeparated: view.commaSeparated,
    queued: view.queued,
    lastRunAt: view.lastRunAt,
    lastKeywords: view.lastKeywords,
    lastRun: view.lastRun,
    kept: view.kept.length,
    dropped: view.dropped.length,
  };
}

export { EMPTY as EMPTY_FINDER_STORE, MAX_TEXT as FINDER_MAX_TEXT };
export const FINDER_SLUG = slug;
