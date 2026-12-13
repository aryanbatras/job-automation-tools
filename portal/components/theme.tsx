"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";

type Preference = "system" | "light" | "dark";
const STORAGE_KEY = "job-automate:theme";
const CHANGE_EVENT = "job-automate:appearance";
let temporaryPreference: Preference | undefined;

function preference(): Preference {
  if (temporaryPreference) return temporaryPreference;
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function setPreference(value: Preference) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
    temporaryPreference = undefined;
  } catch {
    temporaryPreference = value;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribeToEffectiveTheme(onChange: () => void) {
  const dispose = subscribe(onChange);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onChange);
  return () => {
    dispose();
    media.removeEventListener("change", onChange);
  };
}

function effectiveTheme(): "light" | "dark" {
  const value = preference();
  return value === "system"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    : value;
}

export function SidebarThemeToggle() {
  const theme = React.useSyncExternalStore(subscribeToEffectiveTheme, effectiveTheme, () => "light" as const);
  const next = theme === "dark" ? "light" : "dark";
  const Icon = theme === "dark" ? Sun : Moon;
  const label = `Switch to ${next} mode`;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setPreference(next)}
      className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground"
    >
      <Icon className="size-[18px]" aria-hidden="true" />
    </button>
  );
}

export function ThemeSync() {
  React.useEffect(() => {
    const update = () => { document.documentElement.dataset.theme = effectiveTheme(); };
    update();
    return subscribeToEffectiveTheme(update);
  }, []);
  return null;
}

export function AppearanceSetting() {
  const selected = React.useSyncExternalStore(subscribe, preference, () => "system" as const);

  return (
    <fieldset className="space-y-3">
      <legend className="text-title font-semibold">Appearance</legend>
      <div className="inline-flex flex-wrap gap-1 rounded-full bg-card p-1" aria-label="Color theme">
        {(["system", "light", "dark"] as const).map((value) => (
          <label
            key={value}
            className="relative cursor-pointer rounded-full px-4 py-2 text-label capitalize text-muted-foreground has-checked:bg-accent has-checked:font-semibold has-checked:text-accent-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name="appearance"
              className="sr-only"
              checked={selected === value}
              onChange={() => setPreference(value)}
            />
            {value}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
