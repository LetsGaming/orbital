<template>
  <ion-page class="page-wrapper">
    <PageHeader title="Sync Instances" />

    <ion-content class="page-content">
      <!-- No instances -->
      <EmptyState
        v-if="instanceStore.instances.length < 2"
        :icon="syncOutline"
        title="Not enough instances"
        subtitle="Add at least two Pi-hole instances in Settings to use sync."
      />

      <template v-else>
        <!-- ── Step 1: Source ── -->
        <div class="sync-section">
          <div class="section-label">1 — SOURCE INSTANCE</div>
          <p class="section-hint">Data will be read from this Pi-hole.</p>
          <div class="instance-grid">
            <button
              v-for="inst in instanceStore.instances"
              :key="inst.id"
              class="instance-pick-btn"
              :class="{
                selected: sourceId === inst.id,
                disabled: inst.status === 'offline',
              }"
              :disabled="inst.status === 'offline'"
              @click="selectSource(inst.id)"
            >
              <div
                class="instance-status-dot"
                :class="`status-${inst.status}`"
              />
              <span class="ipb-name">{{ inst.name }}</span>
              <span class="ipb-url text-muted text-xs">{{ inst.url }}</span>
            </button>
          </div>
        </div>

        <!-- ── Step 2: Targets ── -->
        <div class="sync-section">
          <div class="section-label">2 — TARGET INSTANCES</div>
          <p class="section-hint">
            {{
              syncMode === "merge"
                ? "Missing entries are added to these Pi-holes. Merge only adds: nothing is updated or deleted."
                : "These Pi-holes are made to match the source. Existing entries are updated, and entries missing on the source are deleted."
            }}
          </p>
          <div class="instance-grid">
            <button
              v-for="inst in availableTargets"
              :key="inst.id"
              class="instance-pick-btn"
              :class="{
                selected: targetIds.has(inst.id),
                disabled: inst.status === 'offline',
              }"
              :disabled="inst.status === 'offline'"
              @click="toggleTarget(inst.id)"
            >
              <div
                class="instance-status-dot"
                :class="`status-${inst.status}`"
              />
              <span class="ipb-name">{{ inst.name }}</span>
              <span class="ipb-url text-muted text-xs">{{ inst.url }}</span>
              <ion-icon
                v-if="targetIds.has(inst.id)"
                :icon="checkmarkCircleOutline"
                class="ipb-check"
              />
            </button>
          </div>
        </div>

        <!-- ── Step 3: Categories ── -->
        <div class="sync-section">
          <div class="section-label">3 — WHAT TO SYNC</div>
          <p class="section-hint">
            Select the data categories to copy from the source.
          </p>
          <div class="category-grid">
            <label
              v-for="cat in ALL_CATEGORIES"
              :key="cat.key"
              class="category-toggle"
              :class="{ checked: selectedCategories.has(cat.key) }"
            >
              <input
                type="checkbox"
                :checked="selectedCategories.has(cat.key)"
                @change="toggleCategory(cat.key)"
              />
              <div class="ct-icon">
                <ion-icon :icon="cat.icon" />
              </div>
              <div class="ct-text">
                <span class="ct-label">{{ cat.label }}</span>
                <span class="ct-desc text-xs text-muted">{{ cat.desc }}</span>
              </div>
            </label>
          </div>
        </div>

        <!-- ── Step 4: Mode ── -->
        <div class="sync-section">
          <div class="section-label">4 — SYNC MODE</div>
          <p class="section-hint">
            Choose how the target instances should be updated.
          </p>
          <div class="mode-grid">
            <button
              class="mode-btn"
              :class="{ selected: syncMode === 'merge' }"
              @click="syncMode = 'merge'"
            >
              <div class="mode-btn-header">
                <ion-icon :icon="addCircleOutline" class="mode-icon mode-icon-safe" />
                <span class="mode-title">Merge</span>
                <span class="badge badge-green mode-badge">Safe</span>
              </div>
              <p class="mode-desc">
                Add only. Adds entries that are missing on the target. Existing
                entries are not updated or deleted.
              </p>
            </button>
            <button
              class="mode-btn mode-btn-danger"
              :class="{ selected: syncMode === 'overwrite' }"
              @click="syncMode = 'overwrite'"
            >
              <div class="mode-btn-header">
                <ion-icon :icon="trashBinOutline" class="mode-icon mode-icon-danger" />
                <span class="mode-title">Overwrite</span>
                <span class="badge badge-red mode-badge">Destructive</span>
              </div>
              <p class="mode-desc">
                Makes the target match the source. Existing entries are updated.
                Entries on the target that are <strong>missing</strong> on the
                source are <strong>permanently deleted</strong>.
              </p>
            </button>
          </div>

          <div v-if="syncMode === 'overwrite'" class="overwrite-warning">
            <ion-icon :icon="warningOutline" class="warning-icon" />
            <span>
              <strong>Destructive operation.</strong> In the selected
              categories, existing entries are updated, and entries missing on
              the source are permanently deleted. This cannot be undone.
            </span>
          </div>
        </div>

        <!-- ── Run button ── -->
        <div class="sync-section sync-run-row">
          <div class="sync-summary-text text-muted text-sm">
            <template v-if="canSync">
              <span :class="syncMode === 'overwrite' ? 'text-danger' : ''">
                {{ syncMode === 'overwrite' ? 'Overwrite' : 'Merge' }}
              </span>
              <strong>{{ selectedCategories.size }}</strong> categor{{
                selectedCategories.size === 1 ? "y" : "ies"
              }}
              from <strong>{{ sourceName }}</strong> →
              <strong>{{ targetIds.size }}</strong> instance{{
                targetIds.size === 1 ? "" : "s"
              }}
            </template>
            <template v-else>
              Select a source, at least one target, and at least one category.
            </template>
          </div>
          <button
            class="btn btn-primary"
            :disabled="!canSync || isPlanning"
            @click="previewChanges"
          >
            <ion-icon :icon="syncOutline" :class="{ spin: isPlanning }" />
            {{ isPlanning ? "Reading…" : "Preview changes" }}
          </button>
        </div>

        <!-- ── Preview ── -->
        <div v-if="preview" class="sync-section">
          <div class="section-label">PREVIEW</div>
          <p class="section-hint">
            Nothing has been changed yet. Added entries are assigned to the
            default group on the target.
          </p>

          <div
            v-for="target in preview.plans"
            :key="target.targetId"
            class="result-card"
          >
            <div class="result-header">
              <span class="result-name">{{ target.targetName }}</span>
            </div>

            <div
              v-for="change in target.changes"
              :key="change.category"
              class="preview-category"
            >
              <div class="preview-heading">
                <span class="step-label">{{
                  categoryLabel(change.category)
                }}</span>
                <span v-if="!change.error" class="text-xs text-muted">
                  {{ change.add.length }} to add,
                  {{ change.update.length }} to update,
                  {{ change.remove.length }} to remove,
                  {{ change.unchanged }} unchanged
                </span>
              </div>
              <div v-if="change.error" class="text-danger text-sm">
                {{ change.error }}
              </div>
              <details
                v-if="change.add.length"
                :open="disabledCount(change.add) > 0"
              >
                <summary class="text-xs">
                  Add{{ disabledNote(change.add) }}
                </summary>
                <ul class="preview-names">
                  <li v-for="entry in disabledFirst(change.add)" :key="entry.key">
                    {{ entry.key }}{{ entry.enabled ? "" : " (disabled)" }}
                  </li>
                </ul>
              </details>
              <details
                v-if="change.update.length"
                :open="disabledCount(change.update) > 0"
              >
                <summary class="text-xs">
                  Update{{ disabledNote(change.update) }}
                </summary>
                <ul class="preview-names">
                  <li
                    v-for="entry in disabledFirst(change.update)"
                    :key="entry.key"
                  >
                    {{ entry.key }}
                    {{ entry.enabled ? "(enabled)" : "(disabled)" }}
                  </li>
                </ul>
              </details>
              <div v-if="change.remove.length" class="preview-remove">
                <span class="text-xs text-danger">Remove</span>
                <ul class="preview-names">
                  <li v-for="entry in change.remove" :key="entry.raw ?? entry.key">
                    {{ entry.key }}
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <label v-if="emptiedLists.length" class="overwrite-warning">
            <input
              v-model="acknowledged"
              type="checkbox"
              data-testid="ack-empty"
            />
            <span>
              The source has an empty list. I want to delete every entry of:
              <strong>{{ emptiedLists.join(", ") }}</strong>
            </span>
          </label>

          <div class="preview-actions">
            <span v-if="!hasWrites" class="text-muted text-sm">
              Nothing to change.
            </span>
            <button
              class="btn"
              :class="hasRemoves ? 'btn-danger' : 'btn-primary'"
              data-testid="apply"
              :disabled="!canApply"
              @click="apply"
            >
              Apply
            </button>
          </div>
        </div>

        <!-- ── Live results ── -->
        <div v-if="syncResults.length" class="sync-section">
          <div class="section-label">SYNC PROGRESS</div>

          <div
            v-for="result in syncResults"
            :key="result.targetId"
            class="result-card"
            :class="{ 'result-card-ok': result.ok, 'result-card-err': !result.ok }"
          >
            <div class="result-header">
              <ion-icon
                :icon="result.ok ? checkmarkCircleOutline : alertCircleOutline"
                :class="result.ok ? 'icon-ok' : 'icon-err'"
              />
              <span class="result-name">{{ result.targetName }}</span>
              <span
                class="badge"
                :class="overallBadgeClass(result)"
              >{{ overallBadgeLabel(result) }}</span>
            </div>

            <div class="step-list">
              <div
                v-for="step in result.steps"
                :key="step.id"
                class="step-row"
                :class="`step-${step.status}`"
              >
                <ion-icon :icon="stepIcon(step.status)" class="step-icon" />
                <span class="step-label">{{ step.label }}</span>
                <span class="step-detail text-xs text-muted">{{
                  stepDetail(step)
                }}</span>
                <span
                  v-if="step.status === 'done' && step.removed && step.removed > 0"
                  class="badge badge-red step-removed-badge"
                >−{{ step.removed }}</span>
              </div>
            </div>
          </div>
        </div>
      </template>
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonPage, IonContent, IonIcon } from "@ionic/vue";
import {
  syncOutline,
  checkmarkCircleOutline,
  alertCircleOutline,
  ellipseOutline,
  refreshOutline,
  shieldOutline,
  globeOutline,
  checkmarkOutline,
  serverOutline,
  filterOutline,
  readerOutline,
  addCircleOutline,
  trashBinOutline,
  warningOutline,
} from "ionicons/icons";
import { mapStores } from "pinia";
import { useInstanceStore } from "@/stores/instanceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import { planSync, applySync } from "@/services/syncService";
import type {
  SyncCategory,
  SyncItem,
  SyncMode,
  SyncResult,
  SyncStep,
  TargetPlan,
} from "@/services/syncService";
import type { PiholeInstance } from "@/types/instance";

interface CategoryDef {
  key: SyncCategory;
  label: string;
  desc: string;
  icon: string;
}

const ALL_CATEGORIES: CategoryDef[] = [
  {
    key: "adlists",
    label: "Adlists",
    desc: "Block-list subscription URLs",
    icon: globeOutline,
  },
  {
    key: "black",
    label: "Exact blocklist",
    desc: "Manually blocked domains",
    icon: shieldOutline,
  },
  {
    key: "white",
    label: "Exact allowlist",
    desc: "Manually allowed domains",
    icon: checkmarkOutline,
  },
  {
    key: "regex_black",
    label: "Regex blocklist",
    desc: "Regex-based block rules",
    icon: filterOutline,
  },
  {
    key: "regex_white",
    label: "Regex allowlist",
    desc: "Regex-based allow rules",
    icon: readerOutline,
  },
  {
    key: "local_dns",
    label: "Local DNS records",
    desc: "Custom A/AAAA hostname mappings",
    icon: serverOutline,
  },
];

type Connection = Pick<PiholeInstance, "id" | "url" | "apiToken">;

interface Preview {
  plans: TargetPlan[];
  /** Source and targets as they were when the plan was read */
  connections: Connection[];
}

/** Equal for two plans that write the same things, whatever the read order */
function fingerprint(plans: TargetPlan[]): string {
  const entries = (items: SyncItem[]) =>
    items.map((item) => JSON.stringify(item)).sort();
  return JSON.stringify(
    plans.map(({ targetId, changes }) => [
      targetId,
      changes.map((c) => [
        c.category,
        entries(c.add),
        entries(c.update),
        entries(c.remove),
        c.emptySource,
        c.error,
      ]),
    ]),
  );
}

export default defineComponent({
  name: "SyncView",
  components: { IonPage, IonContent, IonIcon, PageHeader, EmptyState },

  data() {
    return {
      syncOutline,
      checkmarkCircleOutline,
      alertCircleOutline,
      ellipseOutline,
      refreshOutline,
      addCircleOutline,
      trashBinOutline,
      warningOutline,

      ALL_CATEGORIES,

      sourceId: null as string | null,
      targetIds: new Set<string>(),
      selectedCategories: new Set<SyncCategory>([
        "adlists",
        "black",
        "white",
        "regex_black",
        "regex_white",
      ]),
      syncMode: "merge" as SyncMode,

      isPlanning: false,
      preview: null as Preview | null,
      acknowledged: false,
      selectionVersion: 0,

      isSyncing: false,
      syncResults: [] as SyncResult[],
    };
  },

  computed: {
    ...mapStores(useInstanceStore),
    notifications() {
      return useNotificationStore();
    },

    availableTargets() {
      return this.instanceStore.instances.filter((i) => i.id !== this.sourceId);
    },

    sourceName(): string {
      return (
        this.instanceStore.instances.find((i) => i.id === this.sourceId)
          ?.name ?? ""
      );
    },

    canSync(): boolean {
      return (
        !!this.sourceId &&
        this.targetIds.size > 0 &&
        this.selectedCategories.size > 0 &&
        !this.isSyncing
      );
    },

    selectionKey(): string {
      return JSON.stringify([
        this.sourceId,
        [...this.targetIds].sort(),
        [...this.selectedCategories].sort(),
        this.syncMode,
      ]);
    },

    plannedChanges(): TargetPlan["changes"] {
      return this.preview?.plans.flatMap((p) => p.changes) ?? [];
    },

    hasRemoves(): boolean {
      return this.plannedChanges.some((c) => c.remove.length > 0);
    },

    hasWrites(): boolean {
      return (
        this.hasRemoves ||
        this.plannedChanges.some((c) => c.add.length + c.update.length > 0)
      );
    },

    emptiedLists(): string[] {
      return (this.preview?.plans ?? []).flatMap((plan) =>
        plan.changes
          .filter((c) => c.emptySource && c.remove.length > 0)
          .map((c) => `${plan.targetName}: ${this.categoryLabel(c.category)}`),
      );
    },

    instanceIds(): string {
      return this.instanceStore.instances.map((i) => i.id).join();
    },

    canApply(): boolean {
      return (
        this.hasWrites &&
        !this.isSyncing &&
        (this.emptiedLists.length === 0 || this.acknowledged)
      );
    },
  },

  watch: {
    instanceIds(): void {
      const exists = (id: string) =>
        this.instanceStore.instances.some((i) => i.id === id);
      if (this.sourceId && !exists(this.sourceId)) this.sourceId = null;
      const kept = [...this.targetIds].filter(exists);
      if (kept.length !== this.targetIds.size) this.targetIds = new Set(kept);
    },
    selectionKey: {
      // Sync flush, so a plan that resolves right after a change is stale.
      flush: "sync",
      handler(): void {
        this.discardPreview();
      },
    },
  },

  ionViewWillLeave() {
    this.discardPreview();
  },

  methods: {
    discardPreview(): void {
      this.selectionVersion++;
      this.preview = null;
    },

    disabledCount(items: SyncItem[]): number {
      return items.filter((i) => !i.enabled).length;
    },

    disabledNote(items: SyncItem[]): string {
      const count = this.disabledCount(items);
      return count ? ` (${count} disabled)` : "";
    },

    disabledFirst(items: SyncItem[]): SyncItem[] {
      return [...items].sort((a, b) => Number(a.enabled) - Number(b.enabled));
    },

    selectSource(id: string): void {
      this.sourceId = id;
      // Remove from targets if it was selected there
      this.targetIds.delete(id);
      this.targetIds = new Set(this.targetIds);
    },

    toggleTarget(id: string): void {
      const next = new Set(this.targetIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      this.targetIds = next;
    },

    toggleCategory(cat: SyncCategory): void {
      const next = new Set(this.selectedCategories);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      this.selectedCategories = next;
    },

    categoryLabel(key: SyncCategory): string {
      return ALL_CATEGORIES.find((c) => c.key === key)!.label;
    },

    /** The planned instances, or null if one was edited or removed since */
    unchangedInstances(connections: Connection[]): PiholeInstance[] | null {
      const found = connections.flatMap((planned) =>
        this.instanceStore.instances.filter(
          (i) =>
            i.id === planned.id &&
            i.url === planned.url &&
            i.apiToken === planned.apiToken,
        ),
      );
      return found.length === connections.length ? found : null;
    },

    readPlan(
      source: PiholeInstance,
      targets: PiholeInstance[],
    ): Promise<TargetPlan[]> {
      return planSync({
        source,
        targets,
        categories: [...this.selectedCategories],
        mode: this.syncMode,
      });
    },

    showPreview(plans: TargetPlan[], connections: Connection[]): void {
      this.acknowledged = false;
      this.preview = { plans, connections };
    },

    async previewChanges(): Promise<void> {
      if (!this.canSync || this.isPlanning) return;

      const source = this.instanceStore.instances.find(
        (i) => i.id === this.sourceId,
      );
      const targets = this.instanceStore.instances.filter((i) =>
        this.targetIds.has(i.id),
      );
      if (!source) return;

      const version = this.selectionVersion;
      const connections = [source, ...targets].map(
        ({ id, url, apiToken }) => ({ id, url, apiToken }),
      );
      this.isPlanning = true;
      this.preview = null;
      this.syncResults = [];

      try {
        const plans = await this.readPlan(source, targets);
        if (version === this.selectionVersion) {
          this.showPreview(plans, connections);
        }
      } catch (err) {
        if (version === this.selectionVersion) {
          this.notifications.error(
            `Preview failed: ${(err as Error)?.message ?? "Unknown error"}`,
          );
        }
      } finally {
        this.isPlanning = false;
      }
    },

    async apply(): Promise<void> {
      if (!this.preview || !this.canApply) return;

      const { plans, connections } = this.preview;
      // A plan is applied at most once.
      this.preview = null;
      const version = this.selectionVersion;
      const edited =
        "Nothing was changed: an instance was edited or removed after the preview. Preview again.";

      const before = this.unchangedInstances(connections);
      if (!before) {
        this.notifications.warning(edited);
        return;
      }

      this.isSyncing = true;
      try {
        const [source, ...planned] = before;
        const fresh = await this.readPlan(source, planned);
        if (version !== this.selectionVersion) {
          this.notifications.warning("Nothing was changed. Preview again.");
          return;
        }
        const current = this.unchangedInstances(connections);
        if (!current) {
          this.notifications.warning(edited);
          return;
        }
        if (fingerprint(fresh) !== fingerprint(plans)) {
          this.showPreview(fresh, connections);
          this.notifications.warning(
            "Nothing was changed: the lists changed after the preview. Check the new preview.",
          );
          return;
        }

        const targets = current.slice(1);
        const results = await applySync(plans, targets, (progress) => {
          this.syncResults = progress;
        });
        if (results.every((r) => r.ok)) {
          this.notifications.success(
            `Sync complete: ${targets.length} instance${targets.length > 1 ? "s" : ""} updated`,
          );
        } else {
          this.notifications.warning(
            "Sync finished with some errors. Check the results below.",
          );
        }
      } catch (err) {
        this.notifications.error(
          `Sync failed: ${(err as Error)?.message ?? "Unknown error"}`,
        );
      } finally {
        this.isSyncing = false;
      }
    },

    stepIcon(status: SyncStep["status"]): string {
      const map: Record<SyncStep["status"], string> = {
        pending: ellipseOutline,
        running: refreshOutline,
        done: checkmarkCircleOutline,
        error: alertCircleOutline,
        skipped: ellipseOutline,
      };
      return map[status];
    },

    stepDetail(step: SyncStep): string {
      if (step.status === "running") return "Working…";
      if (step.status === "pending") return "Waiting";
      if (step.status === "skipped") return step.detail ?? "Skipped";
      if (step.status === "error") return step.detail ?? "Error";
      return step.detail ?? "";
    },

    overallBadgeClass(result: SyncResult): string {
      const hasRunning = result.steps.some((s) => s.status === "running");
      const hasPending = result.steps.some((s) => s.status === "pending");
      if (hasRunning || hasPending) return "badge-amber";
      if (!result.ok) return "badge-red";
      return "badge-green";
    },

    overallBadgeLabel(result: SyncResult): string {
      const hasRunning = result.steps.some((s) => s.status === "running");
      const hasPending = result.steps.some((s) => s.status === "pending");
      if (hasRunning) return "Syncing";
      if (hasPending) return "Queued";
      if (!result.ok) return "Errors";
      return "Done";
    },
  },
});
</script>

<style scoped>
/* ── Layout sections ── */
.sync-section {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: 20px;
  margin-bottom: 16px;
}
.section-hint {
  font-size: 13px;
  color: var(--text-muted);
  margin: 4px 0 14px;
}

/* ── Instance picker grid ── */
.instance-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
}
.instance-pick-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 12px 14px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
  position: relative;
  color: var(--text-primary);
}
.instance-pick-btn:hover:not(.disabled) {
  border-color: var(--accent);
  background: var(--bg-elevated-hover, var(--bg-elevated));
}
.instance-pick-btn.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}
.instance-pick-btn.disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ipb-name {
  font-size: 14px;
  font-weight: 500;
}
.ipb-url {
  font-family: var(--font-mono);
  word-break: break-all;
}
.ipb-check {
  position: absolute;
  top: 10px;
  right: 10px;
  color: var(--accent);
  font-size: 18px;
}

/* ── Category toggles ── */
.category-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
}
.category-toggle {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.category-toggle input {
  display: none;
}
.category-toggle.checked {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}
.category-toggle:hover {
  border-color: var(--accent);
}
.ct-icon {
  font-size: 20px;
  color: var(--accent);
  flex-shrink: 0;
}
.ct-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.ct-label {
  font-size: 13px;
  font-weight: 500;
}

/* ── Run row ── */
.sync-run-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.sync-summary-text strong {
  color: var(--text-primary);
}

/* ── Result cards ── */
.result-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 14px 16px;
  margin-bottom: 10px;
}
.result-card-ok {
  border-left: 3px solid var(--accent-green, #4ade80);
}
.result-card-err {
  border-left: 3px solid var(--accent-red, #f87171);
}
.result-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.result-name {
  font-weight: 500;
  font-size: 14px;
  flex: 1;
}
.icon-ok {
  color: var(--accent-green, #4ade80);
  font-size: 18px;
}
.icon-err {
  color: var(--accent-red, #f87171);
  font-size: 18px;
}

/* ── Step list ── */
.step-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.step-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  font-size: 13px;
}
.step-running {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
.step-done {
  background: color-mix(in srgb, var(--accent-green, #4ade80) 6%, transparent);
}
.step-error {
  background: color-mix(in srgb, var(--accent-red, #f87171) 8%, transparent);
}
.step-icon {
  font-size: 15px;
  flex-shrink: 0;
}
.step-running .step-icon {
  color: var(--accent);
}
.step-done .step-icon {
  color: var(--accent-green, #4ade80);
}
.step-error .step-icon {
  color: var(--accent-red, #f87171);
}
.step-label {
  min-width: 140px;
  font-weight: 500;
}
.step-detail {
  flex: 1;
  text-align: right;
}

/* ── Preview ── */
.preview-category {
  padding: 6px 8px;
  font-size: 13px;
}
.preview-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.preview-names {
  margin: 4px 0;
  padding-left: 18px;
  max-height: 200px;
  overflow-y: auto;
  font-family: var(--font-mono);
  font-size: 12px;
  word-break: break-all;
}
.preview-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 12px;
}

/* ── Mode selector ── */
.mode-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.mode-btn {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
  color: var(--text-primary);
}
.mode-btn:hover {
  border-color: var(--accent);
}
.mode-btn.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}
.mode-btn-danger.selected {
  border-color: var(--accent-red, #f87171);
  background: color-mix(in srgb, var(--accent-red, #f87171) 8%, transparent);
}
.mode-btn-danger:hover {
  border-color: var(--accent-red, #f87171);
}
.mode-btn-header {
  display: flex;
  align-items: center;
  gap: 8px;
}
.mode-title {
  font-size: 14px;
  font-weight: 600;
  flex: 1;
}
.mode-icon {
  font-size: 18px;
}
.mode-icon-safe {
  color: var(--accent-green, #4ade80);
}
.mode-icon-danger {
  color: var(--accent-red, #f87171);
}
.mode-badge {
  font-size: 10px;
}
.mode-desc {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0;
}

/* ── Overwrite warning banner ── */
.overwrite-warning {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 12px;
  padding: 12px 14px;
  background: color-mix(in srgb, var(--accent-red, #f87171) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent-red, #f87171) 35%, transparent);
  border-radius: var(--radius-md);
  font-size: 13px;
  color: var(--text-primary);
  line-height: 1.5;
}
.warning-icon {
  color: var(--accent-red, #f87171);
  font-size: 18px;
  flex-shrink: 0;
  margin-top: 1px;
}

.text-danger {
  color: var(--accent-red, #f87171);
  font-weight: 500;
}

.step-removed-badge {
  font-size: 10px;
  margin-left: 4px;
  flex-shrink: 0;
}

@media (max-width: 600px) {
  .mode-grid {
    grid-template-columns: 1fr;
  }
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
.spin {
  animation: spin 0.9s linear infinite;
  display: inline-block;
}

@media (max-width: 600px) {
  .sync-run-row {
    flex-direction: column;
    align-items: stretch;
  }
  .sync-run-row .btn {
    width: 100%;
    justify-content: center;
  }
  .step-detail {
    display: none;
  }
}
</style>
