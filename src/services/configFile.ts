import { sanitizeSettings, type AppSettings } from "@/composables/useAppSettings";
import { isLegacyRecord, type NewInstanceConfig } from "@/types/instance";

export interface ParsedConfig {
  instances: NewInstanceConfig[];
  settings: Partial<AppSettings>;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Comparison form of an instance URL. */
export function urlKey(url: string): string {
  try {
    return new URL(url).href.replace(/\/+$/, "");
  } catch {
    return url;
  }
}

function parseInstance(entry: unknown, index: number): NewInstanceConfig {
  const fail = (reason: string) =>
    new Error(`Instance ${index + 1}: ${reason}`);

  if (!isObject(entry)) throw fail("not an object");
  const { name, url, apiToken } = entry;
  if (typeof name !== "string" || !name.trim()) throw fail("missing name");
  if (typeof apiToken !== "string") throw fail("missing password");
  if (typeof url !== "string") throw fail("missing URL");

  const trimmed = url.trim().replace(/\/+$/, "");
  let protocol: string;
  try {
    protocol = new URL(trimmed).protocol;
  } catch {
    throw fail("invalid URL");
  }
  if (protocol !== "http:" && protocol !== "https:")
    throw fail("URL must use http or https");

  return { name, url: trimmed, apiToken, legacyV5: isLegacyRecord(entry) };
}

export function parseConfig(text: string): ParsedConfig {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // The parser message can quote the file, which holds passwords.
    throw new Error("File is not valid JSON");
  }
  if (!isObject(data) || !Array.isArray(data.instances))
    throw new Error("Invalid config file");
  if (data.settings !== undefined && !isObject(data.settings))
    throw new Error("Invalid settings");

  return {
    instances: data.instances.map(parseInstance),
    settings: sanitizeSettings(data.settings),
  };
}
