import { createHash } from "node:crypto";
import {
  COMPANY_ID,
  dataPath,
  isoNow,
  readJson,
  StoreError,
  text,
  writeJsonAtomic,
} from "./store";

export type Ats = "greenhouse" | "lever" | "ashby" | "workday" | "wellfound" | "google-forms" | "generic" | "unknown";

export interface Company {
  id: string;
  name: string;
  domain: string;
  careersUrl: string;
  ats: Ats;
  supported: boolean;
  enabled: boolean;
  policy: { captcha: string };
  notes: string;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CompanyStore {
  version: 1;
  updatedAt: string;
  items: Company[];
}

const file = () => dataPath("companies.json");
const SUPPORTED = new Set<Ats>(["wellfound", "ashby", "google-forms", "generic"]);

export function detectAts(raw: unknown): Ats {
  const value = String(raw ?? "").toLowerCase();
  if (!value) return "unknown";
  if (value.includes("greenhouse.io") || value.includes("boards.greenhouse")) return "greenhouse";
  if (value.includes("lever.co") || value.includes("jobs.lever")) return "lever";
  if (value.includes("ashbyhq.com")) return "ashby";
  if (value.includes("myworkdayjobs.com") || value.includes("workday.com")) return "workday";
  if (value.includes("wellfound.com")) return "wellfound";
  if (value.includes("docs.google.com/forms")) return "google-forms";
  return "generic";
}

export const isSupported = (ats: Ats) => SUPPORTED.has(ats);

function load(): CompanyStore {
  return readJson<CompanyStore>(file(), { version: 1, updatedAt: new Date(0).toISOString(), items: [] });
}

function persist(store: CompanyStore) {
  writeJsonAtomic(file(), { ...store, version: 1, updatedAt: isoNow() });
}

const domainOf = (raw: string) => {
  try {
    return new URL(raw).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

export function listCompanies() {
  return load().items.sort((left, right) => left.name.localeCompare(right.name));
}

export function getCompany(id: string): Company {
  if (!COMPANY_ID.test(id)) throw new StoreError(400, "invalid_company_id");
  const found = load().items.find((item) => item.id === id);
  if (!found) throw new StoreError(404, "company_not_found");
  return found;
}

export function upsertCompany(input: Record<string, unknown>): { company: Company; created: boolean } {
  const name = text(input.name, 200);
  const careersUrl = text(input.careersUrl, 600);
  if (!name) throw new StoreError(422, "invalid_company", { errors: ["name"] });
  if (careersUrl && !/^https?:\/\//i.test(careersUrl)) {
    throw new StoreError(422, "invalid_company", { errors: ["careersUrl"] });
  }
  const store = load();
  const digest = createHash("sha1").update(`${name.toLowerCase()}|${careersUrl}`).digest("hex").slice(0, 8);
  const id = `company-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)}-${digest}`;
  const existing = store.items.find(
    (item) => item.id === id || (careersUrl && item.careersUrl === careersUrl) || item.name.toLowerCase() === name.toLowerCase(),
  );
  const now = isoNow();
  const ats = detectAts(careersUrl || name);
  const company: Company = {
    id: existing?.id ?? id,
    name,
    domain: domainOf(careersUrl) || existing?.domain || "",
    careersUrl,
    ats,
    supported: isSupported(ats),
    enabled: typeof input.enabled === "boolean" ? input.enabled : existing?.enabled ?? true,
    policy: { captcha: String((input.policy as { captcha?: string } | undefined)?.captcha ?? existing?.policy.captcha ?? "stop") },
    notes: String(input.notes ?? existing?.notes ?? "").slice(0, 4000),
    lastActivityAt: existing?.lastActivityAt ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  store.items = existing ? store.items.map((item) => (item.id === company.id ? company : item)) : [...store.items, company];
  persist(store);
  return { company, created: !existing };
}

export function patchCompany(id: string, patch: Record<string, unknown>): Company {
  const current = getCompany(id);
  const careersUrl = patch.careersUrl !== undefined ? text(patch.careersUrl, 600) : current.careersUrl;
  if (careersUrl && !/^https?:\/\//i.test(careersUrl)) {
    throw new StoreError(422, "invalid_company", { errors: ["careersUrl"] });
  }
  const ats = patch.careersUrl !== undefined ? detectAts(careersUrl) : current.ats;
  const next: Company = {
    ...current,
    name: patch.name !== undefined ? text(patch.name, 200) : current.name,
    careersUrl,
    domain: domainOf(careersUrl) || current.domain,
    ats,
    supported: isSupported(ats),
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
    policy: patch.policy ? { captcha: String((patch.policy as { captcha?: string }).captcha ?? current.policy.captcha) } : current.policy,
    notes: patch.notes !== undefined ? String(patch.notes).slice(0, 4000) : current.notes,
    updatedAt: isoNow(),
  };
  const store = load();
  store.items = store.items.map((item) => (item.id === id ? next : item));
  persist(store);
  return next;
}

export function deleteCompany(id: string) {
  const store = load();
  if (!store.items.some((item) => item.id === id)) throw new StoreError(404, "company_not_found");
  store.items = store.items.filter((item) => item.id !== id);
  persist(store);
  return { removed: id };
}

export function touchCompany(id: string) {
  try {
    const store = load();
    store.items = store.items.map((item) => (item.id === id ? { ...item, lastActivityAt: isoNow() } : item));
    persist(store);
  } catch {
    // Activity timestamps are decorative.
  }
}
