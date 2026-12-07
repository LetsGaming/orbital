/**
 * useAppSettings
 *
 * User-adjustable app settings, stored in localStorage and shared by all callers.
 */

import { reactive } from "vue";

export interface AppSettings {
  pollInterval: number; // ms
  logRefreshInterval: number; // ms
  defaultDisableDuration: number; // seconds; 0 = indefinite
}

export const SETTING_OPTIONS: Record<
  keyof AppSettings,
  { value: number; label: string }[]
> = {
  pollInterval: [
    { value: 15_000, label: "15 seconds" },
    { value: 30_000, label: "30 seconds" },
    { value: 60_000, label: "1 minute" },
    { value: 300_000, label: "5 minutes" },
  ],
  logRefreshInterval: [
    { value: 3_000, label: "3 seconds" },
    { value: 5_000, label: "5 seconds" },
    { value: 10_000, label: "10 seconds" },
    { value: 30_000, label: "30 seconds" },
  ],
  defaultDisableDuration: [
    { value: 0, label: "Indefinite" },
    { value: 300, label: "5 minutes" },
    { value: 600, label: "10 minutes" },
    { value: 1800, label: "30 minutes" },
    { value: 3600, label: "1 hour" },
  ],
};

const SETTINGS_KEY = "orbital_app_settings";

const DEFAULTS: AppSettings = {
  pollInterval: 30_000,
  logRefreshInterval: 5_000,
  defaultDisableDuration: 0,
};

/** Keeps only known keys that hold a value the Settings selects offer. */
export function sanitizeSettings(raw: unknown): Partial<AppSettings> {
  const result: Partial<AppSettings> = {};
  if (typeof raw !== "object" || raw === null) return result;
  for (const key of Object.keys(SETTING_OPTIONS) as (keyof AppSettings)[]) {
    const value = (raw as Record<string, unknown>)[key];
    const option = SETTING_OPTIONS[key].find((o) => o.value === value);
    if (option) result[key] = option.value;
  }
  return result;
}

const settings = reactive<AppSettings>({ ...DEFAULTS });
let loaded = false;

function load(): void {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) Object.assign(settings, sanitizeSettings(JSON.parse(raw)));
  } catch {
    /* ignore corrupt data */
  }
}

function save(): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function reset(): void {
  Object.assign(settings, DEFAULTS);
  localStorage.removeItem(SETTINGS_KEY);
}

export function useAppSettings() {
  if (!loaded) {
    loaded = true;
    load();
  }
  return { settings, save, reset };
}
