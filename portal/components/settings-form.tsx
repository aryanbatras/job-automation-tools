"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiSend } from "@/lib/client/api";

interface Settings {
  limits: { maxPerRun: number; maxPerDay: number; maxFailures: number; stopOnUnknown: boolean };
  agent: { name: string; model: string | null; steps: number };
}

export const DEFAULT_AGENT_MODEL = "opencode/deepseek-v4.1-flash-free";

export function SettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [settings, setSettings] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);

  function updateLimits(patch: Partial<Settings["limits"]>) {
    setSettings((current) => ({ ...current, limits: { ...current.limits, ...patch } }));
  }

  async function saveSettings() {
    setBusy(true);
    try {
      await apiSend("/api/settings", "PATCH", {
        limits: settings.limits,
        agent: settings.agent,
      });
      toast.success("Settings saved");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save settings");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Limits</h2>
        <p className="mt-1 text-caption text-muted-foreground">
          These caps are high on purpose. A run still stops on any hard stop, unknown answer, or failed check.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Max per run</span>
            <Input
              type="number"
              min={1}
              max={500}
              value={settings.limits.maxPerRun}
              onChange={(event) => updateLimits({ maxPerRun: Number(event.target.value) })}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Max per day</span>
            <Input
              type="number"
              min={1}
              max={5000}
              value={settings.limits.maxPerDay}
              onChange={(event) => updateLimits({ maxPerDay: Number(event.target.value) })}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Max failures</span>
            <Input
              type="number"
              min={0}
              max={100}
              value={settings.limits.maxFailures}
              onChange={(event) => updateLimits({ maxFailures: Number(event.target.value) })}
            />
          </label>
        </div>
        <label className="mt-3 flex items-start gap-2 text-label">
          <input
            type="checkbox"
            checked={settings.limits.stopOnUnknown}
            onChange={(event) => updateLimits({ stopOnUnknown: event.target.checked })}
            className="mt-0.5"
          />
          <span>Stop on an unknown answer. Auto apply requires this.</span>
        </label>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Agent</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Model</span>
            <Input
              value={settings.agent.model ?? ""}
              placeholder={DEFAULT_AGENT_MODEL}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  agent: { ...current.agent, model: event.target.value.trim() || null },
                }))
              }
            />
            <span className="block text-caption text-muted-foreground">Default: {DEFAULT_AGENT_MODEL}</span>
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Steps</span>
            <Input
              type="number"
              min={10}
              max={2000}
              value={settings.agent.steps}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  agent: { ...current.agent, steps: Number(event.target.value) },
                }))
              }
            />
          </label>
        </div>
      </section>

      <div className="flex justify-end">
        <Button disabled={busy} onClick={saveSettings}>
          {busy ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </div>
  );
}
