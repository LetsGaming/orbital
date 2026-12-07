/**
 * Copies selected categories from a source Pi-hole to target Pi-holes.
 * planSync only reads. applySync writes the plan.
 *
 * Invariant: a change is planned only from a source list and a target list that
 * were both read and have the expected shape.
 */

import type { PiholeInstance } from "@/types/instance";
import type { DomainListType } from "@/types/api";
import PiholeApiService, { errorMessage } from "@/services/piholeApi";

// ─── Public types ─────────────────────────────────────────────────────────────

export type SyncCategory =
  | "adlists"
  | "black"
  | "white"
  | "regex_black"
  | "regex_white"
  | "local_dns";

export type SyncMode = "merge" | "overwrite";

export interface SyncOptions {
  /** Instance to read data from */
  source: PiholeInstance;
  /** One or more instances to write data into */
  targets: PiholeInstance[];
  /** Which data categories to sync */
  categories: SyncCategory[];
  /**
   * merge     = only add entries missing on the target (default)
   * overwrite = also update differing entries and remove extra ones
   */
  mode: SyncMode;
}

export interface SyncItem {
  /** Adlist address, domain, or DNS line with single spaces */
  key: string;
  enabled: boolean;
  comment: string;
  groups?: number[];
  /** DNS line as stored on the target. A delete must match it exactly. */
  raw?: string;
}

export interface SyncChange {
  category: SyncCategory;
  add: SyncItem[];
  update: SyncItem[];
  remove: SyncItem[];
  unchanged: number;
  emptySource: boolean;
  error?: string;
}

export interface TargetPlan {
  targetId: string;
  targetName: string;
  changes: SyncChange[];
}

export type SyncStepStatus = "pending" | "running" | "done" | "error" | "skipped";

export interface SyncStep {
  id: string;
  label: string;
  status: SyncStepStatus;
  detail?: string;
  added?: number;
  updated?: number;
  removed?: number;
  skipped?: number;
}

export interface SyncResult {
  targetId: string;
  targetName: string;
  steps: SyncStep[];
  ok: boolean;
}

export type SyncProgressCallback = (results: SyncResult[]) => void;

// ─── Category access ──────────────────────────────────────────────────────────

const LABELS: Record<SyncCategory, string> = {
  adlists: "Adlists",
  black: "Exact blocklist",
  white: "Exact allowlist",
  regex_black: "Regex blocklist",
  regex_white: "Regex allowlist",
  local_dns: "Local DNS records",
};

interface CategoryApi {
  /** DNS names ignore case; regexes and URL paths do not. */
  ignoreCase?: boolean;
  read(i: PiholeInstance): Promise<SyncItem[]>;
  add(i: PiholeInstance, item: SyncItem): Promise<void>;
  update(i: PiholeInstance, item: SyncItem): Promise<void>;
  remove(i: PiholeInstance, item: SyncItem): Promise<void>;
}

const adlistApi: CategoryApi = {
  read: async (i) =>
    (await PiholeApiService.getAdlists(i)).map((l) => ({
      key: l.address,
      enabled: !!l.enabled,
      comment: l.comment,
      groups: l.groups,
    })),
  add: (i, item) =>
    PiholeApiService.addAdlist(i, item.key, item.comment, item.enabled),
  update: (i, item) => PiholeApiService.updateAdlist(i, item.key, item),
  remove: (i, item) => PiholeApiService.removeAdlist(i, item.key),
};

const domainApi = (type: DomainListType): CategoryApi => ({
  ignoreCase: type === "black" || type === "white",
  read: async (i) =>
    (await PiholeApiService.getList(i, type)).map((d) => ({
      key: d.domain,
      enabled: !!d.enabled,
      comment: d.comment,
      groups: d.groups,
    })),
  add: (i, item) =>
    PiholeApiService.addToList(i, type, item.key, item.comment, item.enabled),
  update: (i, item) =>
    PiholeApiService.updateListEntry(i, type, item.key, item),
  remove: (i, item) => PiholeApiService.removeFromList(i, type, item.key),
});

const localDnsApi: CategoryApi = {
  ignoreCase: true,
  read: async (i) =>
    (await PiholeApiService.getLocalDns(i)).map((raw) => ({
      key: raw.trim().split(/\s+/).join(" "),
      enabled: true,
      comment: "",
      raw,
    })),
  add: (i, item) => PiholeApiService.addLocalDns(i, item.key),
  // A DNS line is its own identity, so it is never planned for an update.
  update: async () => {},
  remove: (i, item) => PiholeApiService.removeLocalDns(i, item.raw ?? item.key),
};

const CATEGORY_API: Record<SyncCategory, CategoryApi> = {
  adlists: adlistApi,
  black: domainApi("black"),
  white: domainApi("white"),
  regex_black: domainApi("regex_black"),
  regex_white: domainApi("regex_white"),
  local_dns: localDnsApi,
};

// ─── Plan ─────────────────────────────────────────────────────────────────────

type Read = { items: SyncItem[] } | { error: string };

async function read(
  instance: PiholeInstance,
  category: SyncCategory,
  side: "source" | "target",
): Promise<Read> {
  try {
    return { items: await CATEGORY_API[category].read(instance) };
  } catch (err) {
    return { error: `Failed to read from ${side}: ${errorMessage(err)}` };
  }
}

function diff(
  category: SyncCategory,
  source: Read,
  target: Read,
  mode: SyncMode,
): SyncChange {
  const change: SyncChange = {
    category,
    add: [],
    update: [],
    remove: [],
    unchanged: 0,
    emptySource: false,
  };
  if ("error" in source) return { ...change, error: source.error };
  if ("error" in target) return { ...change, error: target.error };

  const { ignoreCase } = CATEGORY_API[category];
  const identity = ({ key }: SyncItem) =>
    ignoreCase ? key.toLowerCase() : key;
  const wanted = new Map(source.items.map((item) => [identity(item), item]));
  const existing = new Map(target.items.map((item) => [identity(item), item]));
  change.emptySource = wanted.size === 0;

  for (const [id, { key, enabled, comment }] of wanted) {
    const current = existing.get(id);
    if (!current) change.add.push({ key, enabled, comment });
    else if (
      mode === "overwrite" &&
      (current.enabled !== enabled || current.comment !== comment)
    )
      change.update.push({
        key: current.key,
        enabled,
        comment,
        groups: current.groups,
      });
    else change.unchanged++;
  }
  if (mode === "overwrite")
    change.remove = target.items.filter((item) => !wanted.has(identity(item)));
  return change;
}

export async function planSync(options: SyncOptions): Promise<TargetPlan[]> {
  const { source, targets, categories, mode } = options;
  const sourceReads = new Map<SyncCategory, Read>();
  for (const category of categories) {
    sourceReads.set(category, await read(source, category, "source"));
  }

  const plans: TargetPlan[] = [];
  for (const target of targets) {
    const changes: SyncChange[] = [];
    for (const category of categories) {
      const from = sourceReads.get(category)!;
      const to =
        "error" in from ? from : await read(target, category, "target");
      changes.push(diff(category, from, to, mode));
    }
    plans.push({ targetId: target.id, targetName: target.name, changes });
  }
  return plans;
}

// ─── Apply ────────────────────────────────────────────────────────────────────

function summary(step: SyncStep, unchanged: number): string {
  const parts: string[] = [];
  if (step.added) parts.push(`${step.added} added`);
  if (step.updated) parts.push(`${step.updated} updated`);
  if (step.removed) parts.push(`${step.removed} removed`);
  if (parts.length === 0) return "Already up to date";
  if (unchanged > 0) parts.push(`${unchanged} unchanged`);
  return parts.join(", ");
}

// Stops at the first failure. Removes run last, so a failed add or update
// leaves the old entries in place.
async function applyChange(
  target: PiholeInstance,
  change: SyncChange,
  step: SyncStep,
): Promise<void> {
  const category = CATEGORY_API[change.category];
  step.added = step.updated = step.removed = 0;
  step.skipped = change.unchanged;
  for (const item of change.add) {
    await category.add(target, item);
    step.added++;
  }
  for (const item of change.update) {
    await category.update(target, item);
    step.updated++;
  }
  for (const item of change.remove) {
    await category.remove(target, item);
    step.removed++;
  }
}

export async function applySync(
  plans: TargetPlan[],
  targets: PiholeInstance[],
  onProgress: SyncProgressCallback,
): Promise<SyncResult[]> {
  const results: SyncResult[] = plans.map((plan) => ({
    targetId: plan.targetId,
    targetName: plan.targetName,
    ok: true,
    steps: plan.changes.map((change) => ({
      id: `${plan.targetId}::${change.category}`,
      label: LABELS[change.category],
      status: "pending" as SyncStepStatus,
    })),
  }));
  const report = () => onProgress(structuredClone(results));
  report();

  for (const [p, plan] of plans.entries()) {
    const result = results[p];
    const target = targets.find((t) => t.id === plan.targetId);

    for (const [c, change] of plan.changes.entries()) {
      const step = result.steps[c];
      step.status = "running";
      report();
      try {
        if (change.error) throw new Error(change.error);
        if (!target) throw new Error("Target instance not found");
        await applyChange(target, change, step);
        step.status = "done";
        step.detail = summary(step, change.unchanged);
      } catch (err) {
        step.status = "error";
        step.detail = errorMessage(err);
        result.ok = false;
      }
      report();
    }
  }
  return results;
}
