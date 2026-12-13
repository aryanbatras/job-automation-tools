"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { apiSend, copyText } from "@/lib/client/api";
import { useUnsaved } from "@/components/profile-dirty";

type Json = Record<string, unknown>;

const CONFIG_SCHEMA = {
  version: "number, schema version",
  onboarding: { confirmed: "boolean, never set this by hand unless onboarding is truly done" },
  identity: { legalName: "string", preferredName: "string" },
  contact: { email: "string", phone: "string", location: "string" },
  resume: { sourcePath: "absolute path to the resume", confirmed: "boolean" },
  links: {
    "linkedin|github|portfolio": { status: "answered | prefer_not_to_disclose | not_applicable | unanswered", value: "string" },
  },
  employment: {
    status: "section status",
    items: [
      {
        company: "string",
        title: "string",
        location: "string",
        start: "string, e.g. 2021-03",
        end: "string, or Present",
        highlights: ["string, one measurable line each"],
      },
    ],
  },
  education: {
    status: "section status",
    items: [{ institution: "string", degree: "string", location: "string", start: "string", end: "string", grade: "string" }],
  },
  skills: { status: "section status", items: ["string"] },
  certifications: { status: "section status", items: ["string"] },
  preferences: {
    targetRoles: ["string"],
    locations: ["string"],
    workModes: ["remote | hybrid | onsite"],
    availability: { status: "field status", value: "string" },
    compensation: { status: "field status", value: "string" },
    travelRelocation: { status: "field status", value: "string" },
  },
  sensitive: {
    workAuthorization: { status: "field status", value: "string, never inferred" },
    sponsorship: { status: "field status", value: "string, never inferred" },
    criminalHistory: { status: "field status", value: "string, never inferred" },
    disability: { status: "field status", value: "string, never inferred" },
    veteranStatus: { status: "field status", value: "string, never inferred" },
    eeoDemographics: { status: "field status", value: "string, never inferred" },
  },
};

const EVERYTHING_SCHEMA = {
  profile: "the full profile object, same shape as profile.json",
  answered: [{ label: "exact question text", value: "answer", status: "answered | prefer_not_to_disclose | not_applicable" }],
  unanswered: [{ label: "question that stopped a run", status: "unanswered" }],
};

function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => {
        void copyText(value).then((ok) =>
          ok ? toast.success(`${label} copied`) : toast.error("Clipboard is blocked in this browser"),
        );
      }}
    >
      Copy
    </Button>
  );
}

export function ProfileRaw({ initial, everything }: { initial: Json; everything: Json }) {
  const router = useRouter();
  const [pasted, setPasted] = React.useState("");
  const [confirmed, setConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [importText, setImportText] = React.useState("");
  const [importing, setImporting] = React.useState(false);
  const [importError, setImportError] = React.useState<string | null>(null);

  useUnsaved(pasted.trim().length > 0 || importText.trim().length > 0);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const next = JSON.parse(pasted);
      if (!next || typeof next !== "object" || Array.isArray(next)) throw new Error("Enter one JSON object.");
      await apiSend("/api/profile", "PUT", next);
      toast.success("Profile replaced from JSON");
      setPasted("");
      setConfirmed(false);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof SyntaxError
          ? "That is not valid JSON."
          : caught instanceof Error
            ? caught.message.replaceAll("_", " ")
            : "Could not save the profile.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function importEverything() {
    setImporting(true);
    setImportError(null);
    try {
      const parsed = JSON.parse(importText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Enter one JSON object.");
      const result = await apiSend<{ profile: boolean; answers: number; pendingAnswers: number }>(
        "/api/profile/bulk",
        "POST",
        parsed,
      );
      toast.success(
        `Imported 1 profile · ${result.answers} answers · ${result.pendingAnswers} unanswered questions`,
      );
      setImportText("");
      router.refresh();
    } catch (caught) {
      setImportError(
        caught instanceof SyntaxError
          ? "That is not valid JSON."
          : caught instanceof Error
            ? caught.message.replaceAll("_", " ")
            : "Could not import the data.",
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Everything JSON</h2>
        <p className="mt-1 max-w-prose text-caption text-muted-foreground">
          One object with the whole profile, every answered question, and every unanswered question. Copy it, edit it,
          then paste it back to add everything at once.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyButton value={JSON.stringify(everything, null, 2)} label="Everything JSON" />
          <CopyButton value={JSON.stringify(EVERYTHING_SCHEMA, null, 2)} label="Import schema" />
        </div>
        <pre className="mt-3 max-h-80 overflow-auto rounded-xl bg-secondary px-4 py-3 font-mono text-caption">
          {JSON.stringify(everything, null, 2)}
        </pre>
        <label className="mt-3 block space-y-1.5">
          <span className="text-label text-muted-foreground">Paste JSON to add everything at once</span>
          <Textarea
            rows={8}
            value={importText}
            placeholder={'{\n  "profile": { ... },\n  "answered": [ ... ],\n  "unanswered": [ ... ]\n}'}
            onChange={(event) => setImportText(event.target.value)}
            className="font-mono text-caption"
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-caption text-muted-foreground">
            Answers merge by question text. A repeated question updates instead of doubling.
          </p>
          <div className="flex items-center gap-3">
            {importError && <span className="text-label text-[var(--bad-ink)]">{importError}</span>}
            <Button disabled={importing || !importText.trim()} onClick={importEverything}>
              {importing ? "Importing…" : "Import JSON"}
            </Button>
          </div>
        </div>
      </section>

      <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Config schema</h2>
        <p className="mt-1 max-w-prose text-caption text-muted-foreground">
          Copy this with the raw JSON. Status values are answered, prefer_not_to_disclose, not_applicable, or
          unanswered. Never invent a sensitive value.
        </p>
        <div className="mt-3">
          <CopyButton value={JSON.stringify(CONFIG_SCHEMA, null, 2)} label="Config schema" />
        </div>
        <pre className="mt-3 max-h-80 overflow-auto rounded-xl bg-secondary px-4 py-3 font-mono text-caption">
          {JSON.stringify(CONFIG_SCHEMA, null, 2)}
        </pre>
      </section>

      <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Raw profile JSON</h2>
        <p className="mt-1 max-w-prose text-caption text-muted-foreground">
          The exact store the engine reads. Give this to an AI with the schema above, then paste the whole edited object
          here. Nothing changes on disk until you confirm and save.
        </p>
        <div className="mt-3">
          <CopyButton value={JSON.stringify(initial, null, 2)} label="Profile JSON" />
        </div>
        <pre className="mt-3 max-h-80 overflow-auto rounded-xl bg-secondary px-4 py-3 font-mono text-caption">
          {JSON.stringify(initial, null, 2)}
        </pre>
        <label className="mt-3 block space-y-1.5">
          <span className="text-label text-muted-foreground">Paste the complete edited JSON</span>
          <Textarea
            rows={8}
            value={pasted}
            placeholder={'{\n  "version": 1,\n  "identity": { ... }\n}'}
            onChange={(event) => setPasted(event.target.value)}
            className="font-mono text-caption"
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-start gap-2 text-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5"
            />
            <span>I confirm this whole object is accurate.</span>
          </label>
          <div className="flex items-center gap-3">
            {error && <span className="text-label text-[var(--bad-ink)]">{error}</span>}
            <Button disabled={!confirmed || busy || !pasted.trim()} onClick={save}>
              {busy ? "Saving…" : "Replace profile"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
