// ─── Instance ─────────────────────────────────────────────────────────────────

export type InstanceStatus = "online" | "offline" | "unknown";

export const LEGACY_V5_MESSAGE =
  "Pi-hole v5 is not supported. Upgrade to v6, then edit this instance and enter the web password.";

export interface PiholeInstance {
  id: string;
  name: string;
  /** Base URL, no trailing slash. e.g. "http://192.168.1.100" */
  url: string;
  /** Web password, used to obtain a session token via POST /api/auth */
  apiToken: string;
  /** apiToken is a Pi-hole v5 API token. It must not be sent to any host. */
  legacyV5?: boolean;
  status: InstanceStatus;
  addedAt: string; // ISO date string
}

export type NewInstanceConfig = Omit<
  PiholeInstance,
  "id" | "status" | "addedAt"
>;
export type UpdateInstanceConfig = Partial<
  Pick<PiholeInstance, "name" | "url" | "apiToken">
>;

/**
 * Classifies a stored or imported record. Records without apiVersion are v5,
 * unless they carry the legacyV5 flag.
 */
export function isLegacyRecord(record: {
  apiVersion?: unknown;
  legacyV5?: unknown;
}): boolean {
  if (record.apiVersion === "v5") return true;
  if (typeof record.legacyV5 === "boolean") return record.legacyV5;
  return record.apiVersion !== "v6";
}
