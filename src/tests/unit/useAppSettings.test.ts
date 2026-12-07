import { describe, it, expect, vi, beforeEach } from "vitest";

const KEY = "orbital_app_settings";
const DEFAULTS = {
  pollInterval: 30000,
  logRefreshInterval: 5000,
  defaultDisableDuration: 0,
};

async function fresh() {
  vi.resetModules();
  const { useAppSettings } = await import("@/composables/useAppSettings");
  return useAppSettings;
}

describe("useAppSettings", () => {
  beforeEach(() => localStorage.clear());

  it("loads stored settings on first use and shares one object", async () => {
    const use = await fresh();
    localStorage.setItem(KEY, JSON.stringify({ pollInterval: 60000 }));
    expect(use().settings.pollInterval).toBe(60000);
    expect(use().settings).toBe(use().settings);
  });

  it.each([
    "not json{",
    "null",
    "7",
    '{"pollInterval":0,"logRefreshInterval":"x","queryLogLimit":9}',
  ])("keeps the defaults for stored %s", async (raw) => {
    localStorage.setItem(KEY, raw);
    const use = await fresh();
    expect({ ...use().settings }).toEqual(DEFAULTS);
  });

  it("reset restores the defaults and removes the stored copy", async () => {
    const use = await fresh();
    const { settings, save, reset } = use();
    settings.pollInterval = 60000;
    save();
    reset();
    expect({ ...settings }).toEqual(DEFAULTS);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
