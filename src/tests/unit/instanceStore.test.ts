/**
 * Unit Tests — instanceStore
 *
 * Covers: CRUD, status resilience, blocking control, getters, persistence, polling.
 * Uses immutable reactive-update pattern introduced in the refactored store.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useInstanceStore } from "@/stores/instanceStore";
import type { NewInstanceConfig, PiholeInstance } from "@/types/instance";
import type { PiholeSummary } from "@/types/api";
import { useNotificationStore } from "@/stores/notificationStore";
import { LEGACY_V5_MESSAGE } from "@/types/instance";
import { flushPromises } from "@vue/test-utils";

vi.mock("@/services/piholeApi", () => ({
  default: {
    getSummary: vi.fn(),
    enableBlocking: vi.fn(),
    disableBlocking: vi.fn(),
    testConnection: vi.fn(),
    endSession: vi.fn(),
    errorMessage: (err: unknown) => (err as Error)?.message ?? "Unknown error",
  },
}));

import PiholeApiService from "@/services/piholeApi";
import { useAppSettings } from "@/composables/useAppSettings";
import { nextTick } from "vue";

const VALID_SUMMARY: PiholeSummary = {
  status: "enabled",
  dns_queries_today: 500,
  ads_blocked_today: 50,
  ads_percentage_today: 10,
  domains_being_blocked: 80000,
  unique_clients: 5,
};

function cfg(overrides: Partial<NewInstanceConfig> = {}): NewInstanceConfig {
  return {
    name: "Test Pi-hole",
    url: "http://192.168.1.100",
    apiToken: "abc123",
    ...overrides,
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(PiholeApiService.getSummary).mockResolvedValue(VALID_SUMMARY);
  vi.mocked(PiholeApiService.enableBlocking).mockResolvedValue({
    status: "enabled",
  });
  vi.mocked(PiholeApiService.disableBlocking).mockResolvedValue({
    status: "disabled",
  });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ── addInstance ───────────────────────────────────────────────────────────────
describe("instanceStore.addInstance", () => {
  it("adds an instance with generated id", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    expect(store.instances).toHaveLength(1);
    expect(store.instances[0].id).toMatch(/^ph_/);
    expect(store.instances[0].name).toBe("Test Pi-hole");
  });

  it("sets the first instance as active", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    expect(store.activeInstanceId).toBe(store.instances[0].id);
  });

  it("sets status to unknown initially", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    expect(store.instances[0].status).toBe("unknown");
  });

  it("strips trailing slash from URL", () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ url: "http://pi.hole/" }));
    expect(store.instances[0].url).toBe("http://pi.hole");
  });

  it("does not change active when adding a second instance", () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "First" }));
    const firstId = store.instances[0].id;
    store.addInstance(cfg({ name: "Second" }));
    expect(store.activeInstanceId).toBe(firstId);
  });

  it("persists to localStorage", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const saved = JSON.parse(localStorage.getItem("orbital_instances") ?? "{}");
    expect(saved.instances).toHaveLength(1);
  });

  it("initialises loading[id] = false after refresh settles", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);
    expect(store.loading[id]).toBe(false);
  });

  it("initialises errors[id] = null", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    expect(store.errors[id]).toBeNull();
  });
});

// ── updateInstance ────────────────────────────────────────────────────────────
describe("instanceStore.updateInstance", () => {
  it("updates allowed fields", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    store.updateInstance(id, { name: "Updated Name", apiToken: "new-token" });
    expect(store.instances[0].name).toBe("Updated Name");
    expect(store.instances[0].apiToken).toBe("new-token");
  });

  it("resets fail counter after update", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    store.updateInstance(id, { name: "New" });
    expect(store._failCount[id]).toBe(0);
  });

  it("throws when instance not found", () => {
    const store = useInstanceStore();
    expect(() => store.updateInstance("nonexistent", { name: "x" })).toThrow();
  });
});

// ── removeInstance ────────────────────────────────────────────────────────────
describe("instanceStore.removeInstance", () => {
  it("removes the instance", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    store.removeInstance(store.instances[0].id);
    expect(store.instances).toHaveLength(0);
  });

  it("clears summaryData for removed instance", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);
    store.removeInstance(id);
    expect(store.summaryData[id]).toBeUndefined();
  });

  it("clears loading/errors/failCount for removed instance", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    store.removeInstance(id);
    expect(store.loading[id]).toBeUndefined();
    expect(store.errors[id]).toBeUndefined();
    expect(store._failCount[id]).toBeUndefined();
  });

  it("promotes next instance as active when active is removed", () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "A" }));
    store.addInstance(cfg({ name: "B" }));
    const firstId = store.instances[0].id;
    store.removeInstance(firstId);
    expect(store.activeInstanceId).toBe(store.instances[0].id);
  });

  it("sets activeInstanceId to null when last instance removed", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    store.removeInstance(store.instances[0].id);
    expect(store.activeInstanceId).toBeNull();
  });
});

// ── setActiveInstance ─────────────────────────────────────────────────────────
describe("instanceStore.setActiveInstance", () => {
  it("sets the active instance", () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "A" }));
    store.addInstance(cfg({ name: "B" }));
    const secondId = store.instances[1].id;
    store.setActiveInstance(secondId);
    expect(store.activeInstanceId).toBe(secondId);
  });

  it("ignores unknown id", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const originalId = store.activeInstanceId;
    store.setActiveInstance("nonexistent");
    expect(store.activeInstanceId).toBe(originalId);
  });
});

// ── refreshInstance ───────────────────────────────────────────────────────────
describe("instanceStore.refreshInstance", () => {
  it("sets status to online on success", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    await store.refreshInstance(store.instances[0].id);
    expect(store.instances[0].status).toBe("online");
  });

  it("stores summary data", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);
    expect(store.summaryData[id].dns_queries_today).toBe(500);
  });

  it("updates summaryData reactively (new object reference)", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    const before = store.summaryData;
    await store.refreshInstance(id);
    expect(store.summaryData).not.toBe(before);
    expect(store.summaryData[id]).toBeDefined();
  });

  it("keeps status as-is on first failure (resilience)", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);

    vi.mocked(PiholeApiService.getSummary).mockRejectedValue(
      new Error("refused"),
    );
    await store.refreshInstance(id);
    expect(store.instances[0].status).not.toBe("offline");
    expect(store.errors[id]).toBeTruthy();
  });

  it("sets status to offline after OFFLINE_THRESHOLD consecutive failures", async () => {
    vi.mocked(PiholeApiService.getSummary).mockRejectedValue(
      new Error("refused"),
    );
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);
    await store.refreshInstance(id);
    expect(store.instances[0].status).toBe("offline");
  });

  it("resets fail counter and goes back online after recovery", async () => {
    vi.mocked(PiholeApiService.getSummary).mockRejectedValue(
      new Error("refused"),
    );
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);
    await store.refreshInstance(id);
    expect(store.instances[0].status).toBe("offline");

    vi.mocked(PiholeApiService.getSummary).mockResolvedValue(VALID_SUMMARY);
    await store.refreshInstance(id);
    expect(store.instances[0].status).toBe("online");
    expect(store._failCount[id]).toBe(0);
  });

  it("stores error message on failure", async () => {
    vi.mocked(PiholeApiService.getSummary).mockRejectedValue(
      new Error("Timeout"),
    );
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);
    expect(store.errors[id]).toBeTruthy();
  });

  it("clears loading flag after completion", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.refreshInstance(id);
    expect(store.loading[id]).toBe(false);
  });

  it("is a no-op for unknown id", async () => {
    const store = useInstanceStore();
    await expect(store.refreshInstance("ghost")).resolves.toBeUndefined();
  });
});

// ── Blocking control ──────────────────────────────────────────────────────────
describe("instanceStore.enableBlocking", () => {
  it("calls API and refreshes", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.enableBlocking(id);
    expect(PiholeApiService.enableBlocking).toHaveBeenCalled();
    expect(PiholeApiService.getSummary).toHaveBeenCalled();
  });

  it("throws for unknown instance", async () => {
    const store = useInstanceStore();
    await expect(store.enableBlocking("bad-id")).rejects.toThrow(
      "Instance not found",
    );
  });
});

describe("instanceStore.disableBlocking", () => {
  it("calls API with seconds", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    const id = store.instances[0].id;
    await store.disableBlocking(id, 300);
    expect(PiholeApiService.disableBlocking).toHaveBeenCalledWith(
      expect.objectContaining({ id }),
      300,
    );
  });
});

describe("instanceStore.enableAllBlocking", () => {
  it("calls enableBlocking for each online instance", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "A" }));
    store.addInstance(cfg({ name: "B" }));
    await store.refreshAll();
    vi.mocked(PiholeApiService.enableBlocking).mockClear();
    await store.enableAllBlocking();
    expect(PiholeApiService.enableBlocking).toHaveBeenCalledTimes(2);
  });
});

// ── Getters ───────────────────────────────────────────────────────────────────
describe("instanceStore getters", () => {
  it("onlineCount and offlineCount", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "Online" }));
    store.addInstance(cfg({ name: "Offline" }));
    await flushPromises();

    vi.mocked(PiholeApiService.getSummary)
      .mockResolvedValueOnce(VALID_SUMMARY)
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(VALID_SUMMARY)
      .mockRejectedValueOnce(new Error("down"));

    await store.refreshAll();
    await store.refreshAll();
    expect(store.onlineCount).toBe(1);
    expect(store.offlineCount).toBe(1);
  });

  it("sortedInstances puts online first", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "Offline" }));
    store.addInstance(cfg({ name: "Online" }));
    vi.mocked(PiholeApiService.getSummary)
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(VALID_SUMMARY);
    await store.refreshAll();
    expect(store.sortedInstances[0].status).toBe("online");
  });

  it("activeInstance returns the correct instance", () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "Alpha" }));
    expect(store.activeInstance?.name).toBe("Alpha");
  });

  it("activeSummary returns null with no active instance", () => {
    const store = useInstanceStore();
    expect(store.activeSummary).toBeNull();
  });

  it("globalBlockingStatus is enabled when all online are enabled", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    await store.refreshAll();
    expect(store.globalBlockingStatus).toBe("enabled");
  });

  it("globalBlockingStatus is mixed when statuses differ", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "A" }));
    store.addInstance(cfg({ name: "B" }));
    await flushPromises();
    vi.mocked(PiholeApiService.getSummary)
      .mockResolvedValueOnce({ ...VALID_SUMMARY, status: "enabled" })
      .mockResolvedValueOnce({ ...VALID_SUMMARY, status: "disabled" });
    await store.refreshAll();
    expect(store.globalBlockingStatus).toBe("mixed");
  });

  it("globalBlockingStatus is unknown when no instances are online", () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    expect(store.globalBlockingStatus).toBe("unknown");
  });
});

// ── Persistence ───────────────────────────────────────────────────────────────
describe("instanceStore persistence", () => {
  it("_loadFromStorage restores instances", () => {
    const mockStorage = {
      instances: [
        {
          id: "ph_abc",
          name: "Restored",
          url: "http://pi.hole",
          apiToken: "tok",
          status: "unknown",
          addedAt: "",
        },
      ],
      activeInstanceId: "ph_abc",
    };
    localStorage.setItem("orbital_instances", JSON.stringify(mockStorage));

    const store = useInstanceStore();
    store._loadFromStorage();
    expect(store.instances).toHaveLength(1);
    expect(store.instances[0].name).toBe("Restored");
    expect(store.activeInstanceId).toBe("ph_abc");
  });

  it("initialises transient state for restored instances", () => {
    localStorage.setItem(
      "orbital_instances",
      JSON.stringify({
        instances: [
          {
            id: "ph_abc",
            name: "R",
            url: "http://pi.hole",
            apiToken: "t",
            status: "unknown",
            addedAt: "",
          },
        ],
        activeInstanceId: "ph_abc",
      }),
    );
    const store = useInstanceStore();
    store._loadFromStorage();
    expect(store.loading["ph_abc"]).toBe(false);
    expect(store.errors["ph_abc"]).toBeNull();
    expect(store._failCount["ph_abc"]).toBe(0);
  });

  it("falls back to first instance if saved activeId is gone", () => {
    localStorage.setItem(
      "orbital_instances",
      JSON.stringify({
        instances: [
          {
            id: "ph_xyz",
            name: "Only",
            url: "http://pi.hole",
            apiToken: "t",
            status: "unknown",
            addedAt: "",
          },
        ],
        activeInstanceId: "ph_gone",
      }),
    );
    const store = useInstanceStore();
    store._loadFromStorage();
    expect(store.activeInstanceId).toBe("ph_xyz");
  });

  it("handles corrupted localStorage gracefully", () => {
    localStorage.setItem("orbital_instances", "not-valid-json{{{");
    const store = useInstanceStore();
    expect(() => store._loadFromStorage()).not.toThrow();
    expect(store.instances).toHaveLength(0);
  });
});

// ── Polling ───────────────────────────────────────────────────────────────────
describe("instanceStore polling", () => {
  it("_startPolling calls refreshAll on interval", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    await store.refreshAll();
    vi.mocked(PiholeApiService.getSummary).mockClear();

    store._startPolling();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(vi.mocked(PiholeApiService.getSummary)).toHaveBeenCalled();
    store._stopPolling();
  });

  it("_stopPolling prevents further calls", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    store._startPolling();
    store._stopPolling();
    vi.mocked(PiholeApiService.getSummary).mockClear();
    vi.advanceTimersByTime(30_000);
    expect(PiholeApiService.getSummary).not.toHaveBeenCalled();
  });

  it("calling _startPolling twice does not double-poll", () => {
    const store = useInstanceStore();
    store._startPolling();
    store._startPolling();
    expect(store._pollHandle).toBeTruthy();
    store._stopPolling();
  });
});

describe("instanceStore poll interval setting", () => {
  afterEach(() => useAppSettings().reset());

  it("polls at pollInterval and restarts when it changes", async () => {
    const { settings } = useAppSettings();
    settings.pollInterval = 60_000;
    const store = useInstanceStore();
    store.addInstance(cfg());
    await store.refreshAll();
    vi.mocked(PiholeApiService.getSummary).mockClear();
    store._startPolling();

    await vi.advanceTimersByTimeAsync(59_999);
    expect(PiholeApiService.getSummary).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(PiholeApiService.getSummary).toHaveBeenCalledTimes(1);

    settings.pollInterval = 15_000;
    await nextTick();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(PiholeApiService.getSummary).toHaveBeenCalledTimes(2);

    store._stopPolling();
    settings.pollInterval = 30_000;
    await nextTick();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(PiholeApiService.getSummary).toHaveBeenCalledTimes(2);
  });
});

describe("instanceStore corrupt storage", () => {
  const good = { id: "a", name: "A", url: "http://a", apiToken: "t" };

  it.each(["null", "7", '{"instances":"x"}', '{"instances":{}}'])(
    "loads nothing from %s",
    (raw) => {
      localStorage.setItem("orbital_instances", raw);
      const store = useInstanceStore();
      expect(() => store._loadFromStorage()).not.toThrow();
      expect(store.instances).toEqual([]);
      expect(store.activeInstanceId).toBeNull();
    },
  );

  it("keeps incomplete records through load and save", () => {
    localStorage.setItem(
      "orbital_instances",
      JSON.stringify({
        instances: [
          { ...good, legacyV5: false },
          { id: "b", url: "http://b", apiVersion: "v6" },
          { ...good, id: "c", apiVersion: "v5" },
          { id: "d", url: "http://d" },
        ],
        activeInstanceId: "b",
      }),
    );
    const store = useInstanceStore();
    store._loadFromStorage();
    store._saveToStorage();
    const saved = JSON.parse(localStorage.getItem("orbital_instances") ?? "");
    expect(saved.instances).toEqual([
      { ...good, legacyV5: false },
      {
        id: "b",
        name: "http://b",
        url: "http://b",
        apiToken: "",
        legacyV5: false,
      },
      { ...good, id: "c", legacyV5: true },
      {
        id: "d",
        name: "http://d",
        url: "http://d",
        apiToken: "",
        legacyV5: true,
      },
    ]);
    expect(saved.activeInstanceId).toBe("b");
  });

  it("drops malformed entries and keeps the good ones", () => {
    localStorage.setItem(
      "orbital_instances",
      JSON.stringify({
        instances: [null, {}, { ...good, id: "b", url: 5 }, good],
        activeInstanceId: "b",
      }),
    );
    const store = useInstanceStore();
    store._loadFromStorage();
    expect(store.instances.map((i) => i.id)).toEqual(["a"]);
    expect(store.activeInstanceId).toBe("a");
  });
});

// ── Legacy v5 instances ───────────────────────────────────────────────────────
function seed(extra: Record<string, unknown>) {
  localStorage.setItem(
    "orbital_instances",
    JSON.stringify({
      instances: [
        { id: "a", name: "A", url: "http://a", apiToken: "t", ...extra },
      ],
      activeInstanceId: "a",
    }),
  );
  const store = useInstanceStore();
  store._loadFromStorage();
  return store;
}

describe("instanceStore legacy v5 instances", () => {
  it("flags a stored v5 instance and never calls the API for it", async () => {
    const s = seed({ apiVersion: "v5" });
    await s.refreshAll();
    expect(s.instances[0].legacyV5).toBe(true);
    expect(s.instances[0].status).toBe("offline");
    expect(s.errors.a).toBe(LEGACY_V5_MESSAGE);
    expect(PiholeApiService.getSummary).not.toHaveBeenCalled();
  });

  it("flags a stored instance without apiVersion", () => {
    expect(seed({}).instances[0].legacyV5).toBe(true);
  });

  it("does not flag a stored v6 instance and drops apiVersion", () => {
    const s = seed({ apiVersion: "v6" });
    expect(s.instances[0].legacyV5).toBe(false);
    expect(s.instances[0]).not.toHaveProperty("apiVersion");
  });

  it("keeps a newly added instance unflagged after a reload", () => {
    useInstanceStore().addInstance(cfg());
    setActivePinia(createPinia());
    const s = useInstanceStore();
    s._loadFromStorage();
    expect(s.instances[0].legacyV5).toBe(false);
  });

  it("keeps the flag of an added legacy config across a reload", () => {
    useInstanceStore().addInstance(cfg({ legacyV5: true }));
    setActivePinia(createPinia());
    const s = useInstanceStore();
    s._loadFromStorage();
    expect(s.instances[0].legacyV5).toBe(true);
  });

  it("clears legacyV5 when a new password is saved", () => {
    const s = seed({ apiVersion: "v5" });
    s.updateInstance("a", { apiToken: "new" });
    expect(s.instances[0].legacyV5).toBe(false);
  });

  it("clears legacyV5 when the entered password equals the old token", () => {
    const s = seed({ apiVersion: "v5" });
    s.updateInstance("a", { apiToken: "t" });
    expect(s.instances[0].legacyV5).toBe(false);
  });

  it("keeps legacyV5 when no password is entered", () => {
    const s = seed({ apiVersion: "v5" });
    s.updateInstance("a", { name: "B" });
    s.updateInstance("a", { apiToken: "" });
    expect(s.instances[0].legacyV5).toBe(true);
  });
});

describe("instanceStore blocking results", () => {
  it("restores the previous status when a toggle fails", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg());
    await flushPromises();
    const id = store.instances[0].id;
    vi.mocked(PiholeApiService.enableBlocking).mockRejectedValueOnce(
      new Error("nope"),
    );
    await expect(store.enableBlocking(id)).rejects.toThrow("nope");
    expect(store.summaryData[id].status).toBe("enabled");

    store.summaryData[id].status = "disabled";
    vi.mocked(PiholeApiService.disableBlocking).mockRejectedValueOnce(
      new Error("nope"),
    );
    await expect(store.disableBlocking(id)).rejects.toThrow("nope");
    expect(store.summaryData[id].status).toBe("disabled");
  });

  it("reports ok, failed and skipped instances", async () => {
    const store = useInstanceStore();
    store.addInstance(cfg({ name: "A" }));
    store.addInstance(cfg({ name: "B" }));
    store.addInstance(cfg({ name: "C" }));
    await flushPromises();
    store.instances[2].status = "offline";
    vi.mocked(PiholeApiService.disableBlocking)
      .mockResolvedValueOnce({ status: "disabled" })
      .mockRejectedValueOnce(new Error("boom"));
    await expect(store.disableAllBlocking(60)).resolves.toEqual({
      ok: ["A"],
      failed: [{ name: "B", message: "boom" }],
      skipped: ["C"],
    });
  });
});

describe("corrupt stored instances", () => {
  it("clearing removes the unreadable stored value too", () => {
    localStorage.setItem("orbital_instances", "not-json{{{");
    const s = useInstanceStore();
    s._loadFromStorage();
    s.removeCorruptBackup();
    expect(localStorage.getItem("orbital_instances")).toBeNull();
  });

  const KEY = "orbital_instances";
  const BACKUP = "orbital_instances_corrupt";
  const valid = { id: "a", url: "http://a", apiVersion: "v6" };

  beforeEach(() => setActivePinia(createPinia()));

  it.each([
    ['{"instances":[{"apiToken":"hunter2"'],
    ["null"],
    ['{"other":1}'],
    [JSON.stringify({ instances: [valid, { apiToken: "hunter2" }] })],
  ])("backs up %s, tells the user and logs nothing", (raw) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.setItem(KEY, raw);
    const store = useInstanceStore();
    store._loadFromStorage();

    expect(localStorage.getItem(BACKUP)).toBe(raw);
    expect(useNotificationStore().toasts).toMatchObject([{ type: "error" }]);
    expect(log).not.toHaveBeenCalled();
    store._saveToStorage();
    expect(localStorage.getItem(BACKUP)).toBe(raw);
    log.mockRestore();
  });

  it("does not overwrite the value when the backup cannot be written", () => {
    localStorage.setItem(KEY, "broken");
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const store = useInstanceStore();
    store._loadFromStorage();
    spy.mockClear().mockRestore();
    store._saveToStorage();
    expect(localStorage.getItem(KEY)).toBe("broken");
  });

  it("makes no backup of a valid value", () => {
    localStorage.setItem(KEY, JSON.stringify({ instances: [valid] }));
    useInstanceStore()._loadFromStorage();
    expect(localStorage.getItem(BACKUP)).toBeNull();
    expect(useNotificationStore().toasts).toEqual([]);
  });

  it("removes the backup on request", () => {
    localStorage.setItem(BACKUP, "broken");
    useInstanceStore().removeCorruptBackup();
    expect(localStorage.getItem(BACKUP)).toBeNull();
  });
});

describe("bulk blocking targets", () => {
  it("counts every instance that is not offline", () => {
    setActivePinia(createPinia());
    const store = useInstanceStore();
    store.instances = ["online", "unknown", "offline"].map(
      (status) => ({ id: status, status }) as never,
    );
    expect(store.bulkTargetCount).toBe(2);
  });
});
