<template>
  <ion-page class="page-wrapper">
    <PageHeader title="Block Lists" />

    <ion-content class="page-content">
      <EmptyState
        v-if="!instanceStore.instances.length"
        :icon="shieldOutline"
        title="No instances configured"
      />

      <template v-else>
        <InstanceTabBar
          :instances="instanceStore.instances"
          :selected-id="selectedInstanceId ?? ''"
          @select="selectInstance"
        />

        <div class="list-type-tabs mb-3">
          <button
            v-for="tab in LIST_TABS"
            :key="tab.key"
            class="list-tab"
            :class="{ active: activeTab === tab.key }"
            @click="switchTab(tab.key)"
          >
            {{ tab.label }}
            <span v-if="counts[tab.key] != null" class="tab-count">
              {{ counts[tab.key] }}
            </span>
          </button>
        </div>

        <template v-if="activeTab === 'adlists'">
          <div class="card mb-3">
            <div class="card-header">
              <span class="card-title">ADD ADLIST</span>
            </div>
            <div class="flex gap-2" style="flex-wrap: wrap">
              <input
                v-model="newAdlistUrl"
                class="field-input"
                style="flex: 1; min-width: 200px"
                placeholder="https://hosts.example.com/adlist.txt"
                @keyup.enter="addAdlist"
              />
              <input
                v-model="newAdlistComment"
                class="field-input"
                style="width: 200px"
                placeholder="Comment (optional)"
              />
              <button
                class="btn btn-primary"
                :disabled="!newAdlistUrl || isLoading"
                @click="addAdlist"
              >
                <ion-icon :icon="addOutline" /> Add
              </button>
            </div>

            <div
              v-if="filteredSuggestedLists.length"
              class="suggested-lists mt-3"
            >
              <div class="text-xs text-muted mb-2">
                Quick add popular lists:
              </div>
              <div class="flex gap-2" style="flex-wrap: wrap">
                <button
                  v-for="l in filteredSuggestedLists"
                  :key="l.url"
                  class="btn btn-ghost btn-sm"
                  @click="
                    newAdlistUrl = l.url;
                    newAdlistComment = l.name;
                  "
                >
                  + {{ l.name }}
                </button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <span class="card-title"
                >ADLISTS ({{ sortedAdlists.length }})</span
              >
              <div class="flex gap-2">
                <button
                  class="btn btn-ghost btn-sm"
                  :disabled="isGravityLoading"
                  @click="triggerGravityUpdate"
                >
                  <ion-icon
                    :icon="
                      isGravityLoading ? syncOutline : cloudDownloadOutline
                    "
                    :class="{ spin: isGravityLoading }"
                  />
                  {{ isGravityLoading ? "Updating..." : "Update Gravity" }}
                </button>
                <button
                  class="btn btn-ghost btn-sm"
                  aria-label="Refresh adlists"
                  @click="loadAdlists"
                >
                  <ion-icon :icon="refreshOutline" />
                </button>
              </div>
            </div>

            <div v-if="adlistSortKey" class="sort-pills sort-pills--in-card">
              <span class="text-xs text-muted" style="line-height: 24px"
                >Sort:</span
              >
              <span
                v-for="(level, idx) in adlistSort.levels"
                :key="level.col"
                class="sort-pill"
              >
                <span class="sort-pill-priority">{{ idx + 1 }}</span>
                {{ ADLIST_LABELS[level.col] ?? level.col }}
                {{ level.dir === "asc" ? "↑" : "↓" }}
                <button
                  class="sort-pill-remove"
                  :aria-label="`Remove ${level.col} sort`"
                  @click="onAdlistSortRemove(level.col)"
                >
                  ×
                </button>
              </span>
              <button
                class="btn btn-ghost btn-sm"
                style="padding: 2px 8px; font-size: 11px"
                @click="onAdlistSortClear"
              >
                Clear sort
              </button>
            </div>

            <div v-if="isLoading" class="p-3">
              <div
                v-for="i in 4"
                :key="i"
                class="skeleton"
                style="height: 44px; margin-bottom: 6px"
              />
            </div>
            <table v-else class="data-table">
              <thead>
                <tr>
                  <SortableHeader
                    col="address"
                    label="URL"
                    :sort="adlistSort"
                    :sort-key="adlistSortKey"
                    @sort-changed="onAdlistSortChanged"
                  />
                  <SortableHeader
                    col="comment"
                    label="Comment"
                    :sort="adlistSort"
                    :sort-key="adlistSortKey"
                    @sort-changed="onAdlistSortChanged"
                  />
                  <SortableHeader
                    col="enabled"
                    label="Enabled"
                    :sort="adlistSort"
                    :sort-key="adlistSortKey"
                    @sort-changed="onAdlistSortChanged"
                  />
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="list in sortedAdlists" :key="list.id">
                  <td class="mono" style="max-width: 300px">
                    <span class="truncate" :title="list.address">{{
                      list.address
                    }}</span>
                  </td>
                  <td style="color: var(--text-muted); font-size: 12px">
                    {{ list.comment || "—" }}
                  </td>
                  <td>
                    <span
                      class="badge"
                      :class="list.enabled ? 'badge-green' : 'badge-gray'"
                    >
                      {{ list.enabled ? "On" : "Off" }}
                    </span>
                  </td>
                  <td>
                    <div class="flex gap-2">
                      <button
                        class="btn btn-ghost btn-sm btn-icon"
                        title="Copy"
                        :aria-label="`Copy ${list.address}`"
                        @click="copyToClipboard(list.address)"
                      >
                        <ion-icon :icon="copyOutline" />
                      </button>
                      <button
                        class="btn btn-danger btn-sm btn-icon"
                        title="Remove"
                        :aria-label="`Remove ${list.address}`"
                        @click="askRemove('adlists', list.address)"
                      >
                        <ion-icon :icon="trashOutline" />
                      </button>
                    </div>
                  </td>
                </tr>
                <tr v-if="!sortedAdlists.length && !isLoading">
                  <td
                    colspan="4"
                    style="
                      text-align: center;
                      padding: 30px;
                      color: var(--text-muted);
                    "
                  >
                    No adlists configured
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <template v-else>
          <AddDomainForm
            :placeholder="domainPlaceholder"
            :loading="isLoading"
            @add="addDomain"
          />
          <DomainListTable
            v-model:search-query="domainSearch"
            :title="currentTabLabel"
            :entries="domainList"
            :loading="isLoading"
            @refresh="loadDomainList"
            @remove="(domain: string) => askRemove(activeTab, domain)"
            @copy="copyToClipboard"
          />
        </template>
      </template>
    </ion-content>

    <ion-alert
      :is-open="pendingRemove !== null"
      header="Remove Entry"
      :message="removeMessage"
      :buttons="removeButtons"
      @did-dismiss="pendingRemove = null"
    />
  </ion-page>
</template>

<script lang="ts">
import { defineComponent, markRaw } from "vue";
import { IonPage, IonContent, IonIcon, IonAlert } from "@ionic/vue";
import {
  shieldOutline,
  addOutline,
  cloudDownloadOutline,
  refreshOutline,
  copyOutline,
  trashOutline,
  syncOutline,
} from "ionicons/icons";

import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import SortableHeader from "@/components/ui/SortableHeader.vue";
import InstanceTabBar from "@/components/blocklists/InstanceTabBar.vue";
import AddDomainForm from "@/components/blocklists/AddDomainForm.vue";
import DomainListTable from "@/components/blocklists/DomainListTable.vue";

import { mapStores } from "pinia";
import { useInstanceStore } from "@/stores/instanceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { useClipboard } from "@/composables/useClipboard";
import { useMultiSort } from "@/composables/useMultiSort";
import type { MultiSort } from "@/composables/useMultiSort";
import PiholeApiService from "@/services/piholeApi";
import type { Adlist, DomainEntry, DomainListType } from "@/types/api";
import type { PiholeInstance } from "@/types/instance";

const LIST_TABS = [
  { key: "adlists", label: "Adlists" },
  { key: "black", label: "Blacklist" },
  { key: "white", label: "Whitelist" },
  { key: "regex_black", label: "Regex Block" },
  { key: "regex_white", label: "Regex Allow" },
] as const;

// Static fallbacks
const STATIC_SUGGESTED = [
  {
    name: "StevenBlack",
    url: "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts",
  },
  {
    name: "Disconnect.me",
    url: "https://s3.amazonaws.com/lists.disconnect.me/simple_ad.txt",
  },
];

const ADLIST_LABELS: Record<string, string> = {
  address: "URL",
  comment: "Comment",
  enabled: "Enabled",
};
const ADLIST_ACCESSORS: Partial<
  Record<string, (e: Adlist) => string | number>
> = {
  address: (e) => e.address,
  comment: (e) => e.comment || "",
  enabled: (e) => e.enabled,
};

export default defineComponent({
  name: "BlockListsView",
  components: {
    IonPage,
    IonContent,
    IonIcon,
    IonAlert,
    PageHeader,
    EmptyState,
    SortableHeader,
    InstanceTabBar,
    AddDomainForm,
    DomainListTable,
  },

  data() {
    const { copyToClipboard } = useClipboard();
    return {
      selectedInstanceId: null as string | null,
      activeTab: "adlists" as string,
      isLoading: false as boolean,
      isGravityLoading: false as boolean,
      rawAdlists: markRaw([] as Adlist[]),
      sortedAdlists: [] as Adlist[],
      adlistSortKey: "" as string,
      domainList: markRaw([] as DomainEntry[]),
      domainSearch: "" as string,
      newAdlistUrl: "" as string,
      newAdlistComment: "" as string,
      counts: {} as Record<string, number>,
      loadSeq: 0 as number,
      pendingRemove: null as {
        instance: PiholeInstance;
        tab: string;
        value: string;
      } | null,
      removeButtons: [] as {
        text: string;
        role: string;
        handler?: () => void;
      }[],
      adlistSort: markRaw(useMultiSort()) as MultiSort,
      dynamicSuggested: [] as Array<{ name: string; url: string }>,
      ADLIST_LABELS,
      LIST_TABS,
      copyToClipboard,
      shieldOutline,
      addOutline,
      cloudDownloadOutline,
      refreshOutline,
      copyOutline,
      trashOutline,
      syncOutline,
    };
  },

  computed: {
    ...mapStores(useInstanceStore),

    currentInstance() {
      return (
        this.instanceStore.instances.find(
          (i) => i.id === this.selectedInstanceId,
        ) ?? null
      );
    },
    currentTabLabel(): string {
      return LIST_TABS.find((t) => t.key === this.activeTab)?.label ?? "";
    },
    removeMessage(): string {
      if (!this.pendingRemove) return "";
      const { instance, tab, value } = this.pendingRemove;
      const list = LIST_TABS.find((t) => t.key === tab)?.label;
      return `Remove '${value}' from ${list} on ${instance.name}? This cannot be undone.`;
    },
    domainPlaceholder(): string {
      return this.activeTab.includes("regex")
        ? "e.g. .*\\.ads\\..*"
        : "e.g. ads.example.com";
    },

    /**
     * Filters out suggested lists that are already in the instance's adlists.
     */
    filteredSuggestedLists(): Array<{ name: string; url: string }> {
      const existingUrls = new Set(
        this.rawAdlists.map((a) => a.address.toLowerCase()),
      );
      const allSuggestions = [...STATIC_SUGGESTED, ...this.dynamicSuggested];

      return allSuggestions.filter(
        (s) => !existingUrls.has(s.url.toLowerCase()),
      );
    },
  },

  watch: {
    "instanceStore.instances"() {
      if (this.currentInstance) return;
      const next =
        this.instanceStore.activeInstanceId ??
        this.instanceStore.instances[0]?.id;
      if (next) this.selectInstance(next);
    },
  },

  created() {
    this.removeButtons = [
      { text: "Cancel", role: "cancel" },
      {
        text: "Remove",
        role: "destructive",
        handler: () => {
          const pending = this.pendingRemove;
          if (!pending) return;
          this.pendingRemove = null;
          const asked = pending.instance;
          const instance = this.instanceStore.instances.find(
            (i) => i.id === asked.id,
          );
          if (
            !instance ||
            instance.url !== asked.url ||
            instance.apiToken !== asked.apiToken
          ) {
            useNotificationStore().error(
              `Nothing removed: ${asked.name} was changed or removed`,
            );
            return;
          }
          if (pending.tab === "adlists")
            void this.removeAdlist(pending.value, instance);
          else
            void this.removeDomain(
              pending.value,
              instance,
              pending.tab as DomainListType,
            );
        },
      },
    ];
  },

  mounted() {
    this.selectedInstanceId =
      this.instanceStore.activeInstanceId ??
      this.instanceStore.instances[0]?.id ??
      null;

    if (this.selectedInstanceId) {
      void this.loadAdlists();
    }
    void this.fetchDynamicLists();
  },

  methods: {
    /**
     * Fetches popular lists using a CORS proxy to bypass browser restrictions
     */
    async fetchDynamicLists(): Promise<void> {
      try {
        // We use a CORS proxy because Firebog doesn't allow direct browser access
        const targetUrl = "https://v.firebog.net/hosts/lists.php?type=nocross";
        const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`;

        const response = await fetch(proxyUrl);
        if (!response.ok) throw new Error("Network response was not ok");

        const text = await response.text();
        const urls = text
          .split("\n")
          .filter((url) => url.trim().startsWith("http"));

        // Take a slice and format names for the UI
        this.dynamicSuggested = urls.slice(0, 12).map((url) => {
          // Extract a readable name from the URL
          const parts = url
            .replace("https://", "")
            .replace("http://", "")
            .split("/");
          const name = parts[parts.length - 1] || parts[0];
          return {
            name: name.replace(".txt", "").replace(".hosts", ""),
            url: url.trim(),
          };
        });
      } catch (err) {
        console.warn("Failed to fetch dynamic suggested lists via proxy", err);
        // Fallback: The UI will just show STATIC_SUGGESTED via the computed property
      }
    },

    onAdlistSortChanged(): void {
      this.adlistSortKey = this.adlistSort.levels
        .map((l) => `${l.col}:${l.dir}`)
        .join(",");
      this.rebuildAdlists();
    },

    onAdlistSortRemove(col: string): void {
      this.adlistSort.remove(col);
      this.onAdlistSortChanged();
    },

    onAdlistSortClear(): void {
      this.adlistSort.clear();
      this.onAdlistSortChanged();
    },

    rebuildAdlists(): void {
      if (this.adlistSort.levels.length) {
        this.sortedAdlists = this.adlistSort.apply(
          this.rawAdlists as Adlist[],
          ADLIST_ACCESSORS,
        );
      } else {
        this.sortedAdlists = [...(this.rawAdlists as Adlist[])];
      }
    },

    selectInstance(id: string): void {
      this.selectedInstanceId = id;
      this.rawAdlists = markRaw([]);
      this.domainList = markRaw([]);
      this.counts = {};
      this.rebuildAdlists();
      void this.reload();
    },

    switchTab(key: string): void {
      this.activeTab = key;
      this.domainSearch = "";
      this.domainList = markRaw([]);
      void this.reload();
    },

    reload(): Promise<void> {
      return this.activeTab === "adlists"
        ? this.loadAdlists()
        : this.loadDomainList();
    },

    askRemove(tab: string, value: string): void {
      if (!this.currentInstance) return;
      this.pendingRemove = { instance: this.currentInstance, tab, value };
    },

    async loadAdlists(): Promise<void> {
      if (!this.currentInstance) return;
      const seq = ++this.loadSeq;
      this.isLoading = true;
      try {
        const fetched = await PiholeApiService.getAdlists(this.currentInstance);
        if (seq !== this.loadSeq) return;
        this.rawAdlists = markRaw(fetched);
        this.counts = { ...this.counts, adlists: fetched.length };
        this.rebuildAdlists();
      } catch (err) {
        if (seq !== this.loadSeq) return;
        useNotificationStore().error(
          `Failed to load adlists: ${(err as Error).message}`,
        );
      } finally {
        if (seq === this.loadSeq) this.isLoading = false;
      }
    },

    async loadDomainList(): Promise<void> {
      if (!this.currentInstance) return;
      const seq = ++this.loadSeq;
      const tab = this.activeTab as DomainListType;
      this.isLoading = true;
      try {
        const raw = await PiholeApiService.getList(this.currentInstance, tab);
        if (seq !== this.loadSeq) return;
        this.domainList = markRaw(raw);
        this.counts = { ...this.counts, [tab]: raw.length };
      } catch (err) {
        if (seq !== this.loadSeq) return;
        useNotificationStore().error(
          `Failed to load list: ${(err as Error).message}`,
        );
      } finally {
        if (seq === this.loadSeq) this.isLoading = false;
      }
    },

    async addAdlist(): Promise<void> {
      if (!this.newAdlistUrl || !this.currentInstance) return;
      try {
        await PiholeApiService.addAdlist(
          this.currentInstance,
          this.newAdlistUrl,
          this.newAdlistComment,
        );
        useNotificationStore().success("Adlist added");
        this.newAdlistUrl = "";
        this.newAdlistComment = "";
        await this.reload();
      } catch (err) {
        useNotificationStore().error(`Failed: ${(err as Error).message}`);
      }
    },

    async removeAdlist(url: string, asked?: PiholeInstance): Promise<void> {
      const instance = asked ?? this.currentInstance;
      if (!instance) return;
      try {
        await PiholeApiService.removeAdlist(instance, url);
        useNotificationStore().success("Adlist removed");
        await this.reload();
      } catch (err) {
        useNotificationStore().error(`Failed: ${(err as Error).message}`);
      }
    },

    async addDomain(domain: string, comment: string): Promise<void> {
      if (!this.currentInstance) return;
      const label = this.currentTabLabel;
      try {
        await PiholeApiService.addToList(
          this.currentInstance,
          this.activeTab as DomainListType,
          domain,
          comment,
        );
        useNotificationStore().success(`Added to ${label}: ${domain}`);
        await this.reload();
      } catch (err) {
        useNotificationStore().error(`Failed: ${(err as Error).message}`);
      }
    },

    async removeDomain(
      domain: string,
      instance: PiholeInstance,
      listType: DomainListType,
    ): Promise<void> {
      try {
        await PiholeApiService.removeFromList(instance, listType, domain);
        useNotificationStore().success(`Removed: ${domain}`);
        await this.reload();
      } catch (err) {
        useNotificationStore().error(`Failed: ${(err as Error).message}`);
      }
    },

    async triggerGravityUpdate(): Promise<void> {
      if (!this.currentInstance) return;
      this.isGravityLoading = true;
      try {
        await PiholeApiService.updateGravity(this.currentInstance);
        useNotificationStore().success(
          "Gravity update triggered — running in background",
        );
      } catch (err) {
        useNotificationStore().error(`Failed: ${(err as Error).message}`);
      } finally {
        this.isGravityLoading = false;
      }
    },
  },
});
</script>

<style scoped>
.list-type-tabs {
  display: flex;
  gap: 4px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: 4px;
  flex-wrap: wrap;
}
.list-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  font-size: 13px;
  cursor: pointer;
  border: none;
  background: transparent;
  transition: all 0.15s;
  font-family: var(--font-sans);
}
.list-tab:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
.list-tab.active {
  background: var(--bg-base);
  color: var(--accent-cyan);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}
.tab-count {
  font-family: var(--font-mono);
  font-size: 11px;
  background: var(--bg-hover);
  padding: 1px 5px;
  border-radius: 8px;
  color: var(--text-muted);
}
.suggested-lists {
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
}
@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
.spin {
  display: inline-block;
  animation: spin 1s linear infinite;
}
</style>
