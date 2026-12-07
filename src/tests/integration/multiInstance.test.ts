/**
 * Integration Tests — Multi-Instance Workflows
 *
 * Tests realistic user workflows spanning stores and services.
 * Axios is mocked at the HTTP boundary.
 *
 * NOTE: addInstance triggers an async refreshInstance internally.
 * Tests that rely on the refresh completing must await it explicitly
 * rather than relying on timers, which can cause timeouts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useInstanceStore } from "@/stores/instanceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { flushPromises } from "@vue/test-utils";

vi.mock("axios");
import axios from "axios";

/** v6 HTTP boundary. `down` decides which instance URLs refuse connections. */
function mockPihole(down: (url: string) => boolean = () => false) {
  const post = vi.fn((url: string, ..._rest: unknown[]) =>
    Promise.resolve({
      data:
        url === "/api/auth"
          ? { session: { sid: "sid", valid: true } }
          : { blocking: "enabled" },
    }),
  );
  vi.mocked(axios.create).mockImplementation((config) => {
    // In dev mode the base URL is /pihole-proxy/<base64url of the instance>.
    const encoded = String(config?.baseURL).split("/").pop() ?? "";
    const target = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
    const get = (path: string) => {
      if (down(target)) return Promise.reject(new Error("ECONNREFUSED"));
      return Promise.resolve({
        data:
          path === "/api/dns/blocking"
            ? { blocking: "enabled" }
            : {
                queries: { total: 1000, blocked: 100, percent_blocked: 10 },
                clients: { active: 5, total: 5 },
                gravity: { domains_being_blocked: 80000 },
              },
      });
    };
    return {
      get,
      post,
      interceptors: { request: { use: vi.fn() } },
    } as never;
  });
  return { post };
}

beforeEach(() => {
  setActivePinia(createPinia());
});
afterEach(() => {
  vi.clearAllMocks();
});

// ─── Add instance → refresh ───────────────────────────────────────────────────
describe("Workflow: Add instance and refresh", () => {
  it("adds instance and fetches summary on refreshAll", async () => {
    mockPihole();
    const store = useInstanceStore();
    store.addInstance({
      name: "Home Pi-hole",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    await flushPromises();
    await store.refreshAll();
    expect(store.instances[0].status).toBe("online");
    expect(store.summaryData[store.instances[0].id]).toBeDefined();
  });

  it("marks instance offline when connection fails", async () => {
    mockPihole(() => true);
    const store = useInstanceStore();
    store.addInstance({
      name: "Dead Pi",
      url: "http://dead.local",
      apiToken: "tok",
    });
    await flushPromises();
    await store.refreshAll();
    expect(store.instances[0].status).toBe("offline");
    expect(store.errors[store.instances[0].id]).toBeTruthy();
  });
});

// ─── Multiple instances ───────────────────────────────────────────────────────
describe("Workflow: Multiple instances aggregate", () => {
  it("aggregates queries across all online instances", async () => {
    mockPihole();
    const store = useInstanceStore();
    store.addInstance({
      name: "Pi A",
      url: "http://pi.a",
      apiToken: "tok",
    });
    store.addInstance({
      name: "Pi B",
      url: "http://pi.b",
      apiToken: "tok",
    });
    await flushPromises();
    await store.refreshAll();
    expect(store.onlineCount).toBe(2);
    expect(store.offlineCount).toBe(0);
  });

  it("refreshAll handles mixed online/offline gracefully", async () => {
    mockPihole((url) => url === "http://offline.local");
    const store = useInstanceStore();
    store.addInstance({
      name: "Online",
      url: "http://online.local",
      apiToken: "tok",
    });
    store.addInstance({
      name: "Offline",
      url: "http://offline.local",
      apiToken: "tok",
    });
    await flushPromises();
    await store.refreshAll();
    expect(store.onlineCount).toBe(1);
    expect(store.offlineCount).toBe(1);
  });
});

// ─── Blocking control ─────────────────────────────────────────────────────────
describe("Workflow: Blocking control", () => {
  it("enable all → all instances become enabled", async () => {
    mockPihole();
    const store = useInstanceStore();
    store.addInstance({
      name: "A",
      url: "http://pi.a",
      apiToken: "tok",
    });
    store.addInstance({
      name: "B",
      url: "http://pi.b",
      apiToken: "tok",
    });
    await store.refreshAll();
    await store.enableAllBlocking();
    expect(store.globalBlockingStatus).toBe("enabled");
  });

  it("disable with duration passes seconds to API", async () => {
    const { post } = mockPihole();
    const store = useInstanceStore();
    store.addInstance({
      name: "Pi",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    await store.refreshAll();
    await store.disableBlocking(store.instances[0].id, 600);
    expect(post).toHaveBeenCalledWith("/api/dns/blocking", {
      blocking: false,
      timer: 600,
    });
  });
});

// ─── Persistence ─────────────────────────────────────────────────────────────
describe("Workflow: Persistence", () => {
  it("instances survive a simulated page reload", () => {
    const store1 = useInstanceStore();
    store1.addInstance({
      name: "Persistent Pi",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    const savedId = store1.instances[0].id;

    setActivePinia(createPinia());
    const store2 = useInstanceStore();
    store2._loadFromStorage();
    expect(store2.instances).toHaveLength(1);
    expect(store2.instances[0].id).toBe(savedId);
  });

  it("activeInstanceId is restored correctly", () => {
    const store1 = useInstanceStore();
    store1.addInstance({
      name: "First",
      url: "http://a.local",
      apiToken: "tok",
    });
    store1.addInstance({
      name: "Second",
      url: "http://b.local",
      apiToken: "tok",
    });
    const secondId = store1.instances[1].id;
    store1.setActiveInstance(secondId);

    setActivePinia(createPinia());
    const store2 = useInstanceStore();
    store2._loadFromStorage();
    expect(store2.activeInstanceId).toBe(secondId);
  });
});

// ─── Notifications ────────────────────────────────────────────────────────────
describe("Workflow: Notification feedback", () => {
  it("notificationStore queues and auto-dismisses", async () => {
    vi.useFakeTimers();
    const notif = useNotificationStore();
    notif.success("Saved successfully", 500);
    expect(notif.toasts).toHaveLength(1);
    vi.advanceTimersByTime(600);
    expect(notif.toasts).toHaveLength(0);
    vi.useRealTimers();
  });

  it("multiple toasts are independent", () => {
    vi.useFakeTimers();
    const notif = useNotificationStore();
    notif.success("A", 1000);
    notif.error("B", 2000);
    notif.warning("C", 3000);
    vi.advanceTimersByTime(1001);
    expect(notif.toasts).toHaveLength(2);
    vi.advanceTimersByTime(1001);
    expect(notif.toasts).toHaveLength(1);
    expect(notif.toasts[0].type).toBe("warning");
    vi.useRealTimers();
  });
});

// ─── Gravity update ───────────────────────────────────────────────────────────
describe("Workflow: Gravity update", () => {
  it("updateGravity endpoint is called correctly", async () => {
    const { post } = mockPihole();
    const { default: PiholeApiService } = await import("@/services/piholeApi");
    await PiholeApiService.updateGravity({
      id: "x",
      name: "x",
      url: "http://pi.hole",
      apiToken: "tok",
      status: "online",
      addedAt: "",
    });
    expect(post).toHaveBeenCalledWith(
      "/api/action/gravity",
      null,
      expect.objectContaining({ responseType: "text" }),
    );
  });
});

// ─── Edge cases ───────────────────────────────────────────────────────────────
describe("Edge cases", () => {
  it("removing the last instance resets activeInstanceId to null", () => {
    const store = useInstanceStore();
    store.addInstance({
      name: "Solo",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    store.removeInstance(store.instances[0].id);
    expect(store.activeInstanceId).toBeNull();
  });

  it("refreshInstance on a removed instance is a no-op", async () => {
    const store = useInstanceStore();
    await expect(store.refreshInstance("ghost-id")).resolves.toBeUndefined();
  });

  it("two rapid refreshAll calls do not corrupt state", async () => {
    mockPihole();
    const store = useInstanceStore();
    store.addInstance({
      name: "Pi",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    await flushPromises();
    await Promise.all([store.refreshAll(), store.refreshAll()]);
    expect(store.instances[0].status).toBe("online");
  });
});
