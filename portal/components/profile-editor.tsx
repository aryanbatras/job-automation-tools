"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiSend } from "@/lib/client/api";
import { useUnsaved } from "@/components/profile-dirty";

type Json = Record<string, unknown>;
const STATUSES = ["answered", "prefer_not_to_disclose", "not_applicable", "unanswered"] as const;

const SENSITIVE_KEYS = [
  "workAuthorization",
  "sponsorship",
  "criminalHistory",
  "disability",
  "veteranStatus",
  "eeoDemographics",
] as const;

const LABELS: Record<string, string> = {
  workAuthorization: "Work authorization",
  sponsorship: "Sponsorship",
  criminalHistory: "Criminal history",
  disability: "Disability",
  veteranStatus: "Veteran status",
  eeoDemographics: "EEO demographics",
  travelRelocation: "Travel and relocation",
  targetRoles: "Target roles",
  workModes: "Work modes",
  legalName: "Legal name",
  preferredName: "Preferred name",
};

const labelOf = (key: string) => LABELS[key] ?? key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());

function record(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function setPath(source: Json, dotted: string, value: unknown): Json {
  const next = clone(source);
  const parts = dotted.split(".");
  let cursor: Json = next;
  for (const part of parts.slice(0, -1)) {
    if (!record(cursor[part])) cursor[part] = {};
    cursor = cursor[part] as Json;
  }
  cursor[parts[parts.length - 1]] = value;
  return next;
}

function Field({
  label,
  value,
  onChange,
  multiline,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  return (
    <label className="block min-w-0 space-y-1">
      <span className="text-caption text-muted-foreground">{label}</span>
      {multiline ? (
        <Textarea
          rows={2}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="field-sizing-content min-h-16"
        />
      ) : (
        <Input value={value} onChange={(event) => onChange(event.target.value)} className="h-9" />
      )}
    </label>
  );
}

function Leaf({
  profile,
  path,
  label,
  multiline,
  onChange,
}: {
  profile: Json;
  path: string;
  label: string;
  multiline?: boolean;
  onChange: (path: string, value: unknown) => void;
}) {
  const entry = record(path.split(".").reduce<unknown>((cursor, part) => record(cursor)[part], profile));
  const status = typeof entry.status === "string" ? entry.status : "unanswered";
  const value = typeof entry.value === "string" ? entry.value : "";
  return (
    <div className="min-w-0 space-y-1">
      <span className="text-caption text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <SelectField
          value={status}
          aria-label={`${label} status`}
          onChange={(event) => onChange(`${path}.status`, event.target.value)}
          className="h-9"
          wrapperClassName="w-32 shrink-0"
        >
          {STATUSES.map((option) => (
            <option key={option} value={option}>
              {option.replaceAll("_", " ")}
            </option>
          ))}
        </SelectField>
        {multiline ? (
          <Textarea
            value={value}
            rows={2}
            aria-label={label}
            disabled={status !== "answered"}
            onChange={(event) => onChange(`${path}.value`, event.target.value)}
            className="field-sizing-content min-h-9"
          />
        ) : (
          <Input
            value={value}
            aria-label={label}
            disabled={status !== "answered"}
            onChange={(event) => onChange(`${path}.value`, event.target.value)}
            className="h-9"
          />
        )}
      </div>
    </div>
  );
}

function Section({ title, meta, children }: { title: string; meta?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-card px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-label font-semibold">{title}</h2>
        {meta}
      </div>
      <div className="mt-2.5 space-y-2.5">{children}</div>
    </section>
  );
}

export function ProfileEditor({ initial }: { initial: Json }) {
  const router = useRouter();
  const [profile, setProfile] = React.useState<Json>(() => clone(initial));
  const [baseline, setBaseline] = React.useState<Json>(() => clone(initial));
  const [confirmed, setConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const dirty = JSON.stringify(profile) !== JSON.stringify(baseline);
  useUnsaved(dirty);

  const update = React.useCallback((path: string, value: unknown) => {
    setProfile((current) => setPath(current, path, value));
  }, []);

  const identity = record(profile.identity);
  const contact = record(profile.contact);
  const employment = record(profile.employment);
  const education = record(profile.education);
  const skills = record(profile.skills);
  const certifications = record(profile.certifications);
  const preferences = record(profile.preferences);
  const items = (section: Json) => (Array.isArray(section.items) ? section.items : []);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await apiSend("/api/profile", "PUT", profile);
      setBaseline(clone(profile));
      toast.success("Profile saved");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not save the profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
        <label className="flex items-start gap-2 text-label">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-0.5"
          />
          <span>I confirm these facts are accurate and may be used to fill forms.</span>
        </label>
        <div className="flex items-center gap-3">
          <span className={dirty ? "text-caption text-[var(--bad-ink)]" : "text-caption text-muted-foreground"}>
            {dirty ? "Unsaved changes" : "No unsaved changes"}
          </span>
          {error && <span className="text-label text-[var(--bad-ink)]">{error}</span>}
          <Button disabled={!confirmed || busy || !dirty} onClick={save}>
            {busy ? "Saving…" : "Save profile"}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Identity">
          <div className="grid gap-2 sm:grid-cols-2">
            <Field
              label="Legal name"
              value={String(identity.legalName ?? "")}
              onChange={(value) => update("identity.legalName", value)}
            />
            <Field
              label="Preferred name"
              value={String(identity.preferredName ?? "")}
              onChange={(value) => update("identity.preferredName", value)}
            />
          </div>
        </Section>

        <Section title="Contact">
          <div className="grid gap-2 sm:grid-cols-3">
            {(["email", "phone", "location"] as const).map((key) => (
              <Field
                key={key}
                label={labelOf(key)}
                value={String(contact[key] ?? "")}
                onChange={(value) => update(`contact.${key}`, value)}
              />
            ))}
          </div>
        </Section>
      </div>

      <Section title="Links">
        <div className="grid gap-2 sm:grid-cols-3">
          {["linkedin", "github", "portfolio"].map((key) => (
            <Leaf key={key} profile={profile} path={`links.${key}`} label={labelOf(key)} onChange={update} />
          ))}
        </div>
      </Section>

      <Section
        title="Employment"
        meta={
          <Button
            size="sm"
            variant="outline"
            onClick={() => update("employment.items", [...items(employment), { company: "", title: "" }])}
          >
            Add role
          </Button>
        }
      >
        <Leaf profile={profile} path="employment" label="Section status" onChange={update} />
        {items(employment).map((item, index) => {
          const entry = record(item);
          return (
            <div key={index} className="space-y-2 rounded-lg bg-secondary px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {(["company", "title", "location", "start", "end"] as const).map((key) => (
                    <Field
                      key={key}
                      label={labelOf(key)}
                      value={String(entry[key] ?? "")}
                      onChange={(value) => update(`employment.items.${index}.${key}`, value)}
                    />
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Remove this role"
                  onClick={() => update("employment.items", items(employment).filter((_, position) => position !== index))}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <Field
                label="Highlights, one per line"
                multiline
                value={Array.isArray(entry.highlights) ? entry.highlights.join("\n") : ""}
                onChange={(value) =>
                  update(
                    `employment.items.${index}.highlights`,
                    value.split("\n").map((line) => line.trim()).filter(Boolean),
                  )
                }
              />
            </div>
          );
        })}
      </Section>

      <Section
        title="Education"
        meta={
          <Button
            size="sm"
            variant="outline"
            onClick={() => update("education.items", [...items(education), { institution: "", degree: "" }])}
          >
            Add education
          </Button>
        }
      >
        <Leaf profile={profile} path="education" label="Section status" onChange={update} />
        {items(education).map((item, index) => {
          const entry = record(item);
          return (
            <div key={index} className="flex items-start justify-between gap-2 rounded-lg bg-secondary px-3 py-2.5">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {(["institution", "degree", "location", "start", "end", "grade"] as const).map((key) => (
                  <Field
                    key={key}
                    label={labelOf(key)}
                    value={String(entry[key] ?? "")}
                    onChange={(value) => update(`education.items.${index}.${key}`, value)}
                  />
                ))}
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Remove this education"
                onClick={() => update("education.items", items(education).filter((_, position) => position !== index))}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          );
        })}
      </Section>

      <div className="grid gap-3 lg:grid-cols-2">
        {(
          [
            ["Skills", "skills", skills],
            ["Certifications", "certifications", certifications],
          ] as const
        ).map(([title, key, section]) => (
          <Section key={key} title={title}>
            <Leaf profile={profile} path={key} label="Section status" onChange={update} />
            <Field
              label="Items, one per line"
              multiline
              value={Array.isArray(section.items) ? section.items.join("\n") : ""}
              onChange={(value) =>
                update(
                  `${key}.items`,
                  value.split("\n").map((line) => line.trim()).filter(Boolean),
                )
              }
            />
          </Section>
        ))}
      </div>

      <Section title="Preferences">
        <div className="grid gap-2 sm:grid-cols-3">
          {(["targetRoles", "locations", "workModes"] as const).map((key) => (
            <Field
              key={key}
              label={labelOf(key)}
              value={Array.isArray(preferences[key]) ? (preferences[key] as string[]).join(", ") : ""}
              onChange={(value) =>
                update(
                  `preferences.${key}`,
                  value.split(",").map((entry) => entry.trim()).filter(Boolean),
                )
              }
            />
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {(["availability", "compensation", "travelRelocation"] as const).map((key) => (
            <Leaf key={key} profile={profile} path={`preferences.${key}`} label={labelOf(key)} onChange={update} />
          ))}
        </div>
      </Section>

      <Section title="Sensitive answers">
        <p className="text-caption text-muted-foreground">
          The engine never infers these. Choose an explicit answer, prefer not to disclose, or not applicable.
        </p>
        <div className="grid gap-2 lg:grid-cols-2">
          {SENSITIVE_KEYS.map((key) => (
            <Leaf
              key={key}
              profile={profile}
              path={`sensitive.${key}`}
              label={labelOf(key)}
              onChange={update}
              multiline={key === "disability"}
            />
          ))}
        </div>
      </Section>

    </div>
  );
}
