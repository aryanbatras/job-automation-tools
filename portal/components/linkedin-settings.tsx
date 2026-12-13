"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Settings, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiSend } from "@/lib/client/api";

export interface LinkedInSearch {
  keywords?: string[];
  excludeWords?: string[];
  keywordPool?: string[];
  negativePool?: string[];
  location?: string;
  remoteOnly?: boolean;
  easyApplyOnly?: boolean;
  datePosted?: string;
  experienceLevels?: string[];
}

const EXPERIENCE = ["internship", "entry", "associate", "mid_senior", "director", "executive"];

const unique = (values: string[]) => [...new Set(values.map((value) => value.trim()).filter(Boolean))];

function TagPicker({
  label,
  hint,
  pool,
  active,
  onToggle,
  onAdd,
  onRemove,
  placeholder,
}: {
  label: string;
  hint: string;
  pool: string[];
  active: string[];
  onToggle: (tag: string) => void;
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = React.useState("");
  const tags = unique([...pool, ...active]);

  function add() {
    const tag = draft.trim();
    if (!tag) return;
    onAdd(tag);
    setDraft("");
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-label font-medium">{label}</span>
        <span className="text-caption text-muted-foreground">{active.length} selected</span>
      </div>
      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => {
            const on = active.includes(tag);
            return (
              <span key={tag} className="inline-flex items-center">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onToggle(tag)}
                  className={
                    on
                      ? "rounded-full bg-accent px-3 py-1 text-caption font-medium text-accent-foreground"
                      : "rounded-full bg-secondary px-3 py-1 text-caption text-muted-foreground hover:text-foreground"
                  }
                >
                  {tag}
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${tag}`}
                  onClick={() => onRemove(tag)}
                  className="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
      ) : (
        <p className="text-caption text-muted-foreground">No saved tags yet. Add one below.</p>
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          className="h-9"
        />
        <Button type="button" size="sm" variant="outline" onClick={add} disabled={!draft.trim()}>
          <Plus className="size-3.5" aria-hidden="true" />
          Add
        </Button>
      </div>
      <p className="text-caption text-muted-foreground">{hint}</p>
    </div>
  );
}

export function LinkedInSettings({ search: initial }: { search: LinkedInSearch }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [search, setSearch] = React.useState<LinkedInSearch>(initial);
  const [keywordPool, setKeywordPool] = React.useState<string[]>(() =>
    unique([...(initial.keywordPool ?? []), ...(initial.keywords ?? [])]),
  );
  const [negativePool, setNegativePool] = React.useState<string[]>(() =>
    unique([...(initial.negativePool ?? []), ...(initial.excludeWords ?? [])]),
  );

  const keywords = search.keywords ?? [];
  const negatives = search.excludeWords ?? [];

  function toggle(list: "keywords" | "excludeWords", tag: string) {
    setSearch((current) => {
      const values = current[list] ?? [];
      return {
        ...current,
        [list]: values.includes(tag) ? values.filter((item) => item !== tag) : [...values, tag],
      };
    });
  }

  function addTag(list: "keywords" | "excludeWords", tag: string) {
    const clean = tag.trim();
    if (!clean) return;
    if (list === "keywords") setKeywordPool((current) => unique([...current, clean]));
    else setNegativePool((current) => unique([...current, clean]));
    setSearch((current) =>
      (current[list] ?? []).includes(clean) ? current : { ...current, [list]: [...(current[list] ?? []), clean] },
    );
  }

  function removeTag(list: "keywords" | "excludeWords", tag: string) {
    if (list === "keywords") setKeywordPool((current) => current.filter((item) => item !== tag));
    else setNegativePool((current) => current.filter((item) => item !== tag));
    setSearch((current) => ({ ...current, [list]: (current[list] ?? []).filter((item) => item !== tag) }));
  }

  function toggleExperience(level: string) {
    setSearch((current) => {
      const levels = current.experienceLevels ?? [];
      return {
        ...current,
        experienceLevels: levels.includes(level) ? levels.filter((item) => item !== level) : [...levels, level],
      };
    });
  }

  async function save() {
    setBusy(true);
    try {
      await apiSend("/api/preferences", "PATCH", {
        search: {
          ...search,
          keywords,
          excludeWords: negatives,
          keywordPool,
          negativePool,
        },
      });
      toast.success("LinkedIn search saved");
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save the search");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex h-10 items-center gap-2 rounded-full bg-secondary px-4 text-label font-medium text-foreground hover:bg-accent"
        >
          <Settings className="size-4" aria-hidden="true" />
          Filters
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>LinkedIn search</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <TagPicker
            label="Keywords"
            hint="Tap a tag to use it in the next run. The run uses only the tags you select."
            pool={keywordPool}
            active={keywords}
            onToggle={(tag) => toggle("keywords", tag)}
            onAdd={(tag) => addTag("keywords", tag)}
            onRemove={(tag) => removeTag("keywords", tag)}
            placeholder="Add a keyword, such as backend developer"
          />
          <TagPicker
            label="Negatives"
            hint="Drop any post or job that contains one of the selected words."
            pool={negativePool}
            active={negatives}
            onToggle={(tag) => toggle("excludeWords", tag)}
            onAdd={(tag) => addTag("excludeWords", tag)}
            onRemove={(tag) => removeTag("excludeWords", tag)}
            placeholder="Add a negative, such as unpaid"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-label font-medium">Location</span>
              <Input
                value={search.location ?? ""}
                placeholder="City, country, or Remote"
                onChange={(event) => setSearch((current) => ({ ...current, location: event.target.value }))}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-label font-medium">Date posted</span>
              <SelectField
                value={search.datePosted ?? "7d"}
                onChange={(event) => setSearch((current) => ({ ...current, datePosted: event.target.value }))}
                className="w-full"
              >
                {["24h", "7d", "30d", "any"].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </SelectField>
            </label>
          </div>
          <fieldset>
            <legend className="text-label font-medium">Experience</legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXPERIENCE.map((level) => {
                const on = (search.experienceLevels ?? []).includes(level);
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleExperience(level)}
                    className={
                      on
                        ? "rounded-full bg-accent px-3 py-1 text-caption font-medium text-accent-foreground"
                        : "rounded-full bg-secondary px-3 py-1 text-caption text-muted-foreground hover:text-foreground"
                    }
                  >
                    {level.replaceAll("_", " ")}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-4 text-label">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={search.remoteOnly ?? false}
                onChange={(event) => setSearch((current) => ({ ...current, remoteOnly: event.target.checked }))}
              />
              Remote only
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={search.easyApplyOnly ?? false}
                onChange={(event) => setSearch((current) => ({ ...current, easyApplyOnly: event.target.checked }))}
              />
              Easy Apply only
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
