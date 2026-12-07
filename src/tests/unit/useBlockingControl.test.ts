import { describe, it, expect, vi, beforeEach } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { flushPromises } from "@vue/test-utils";
import { useBlockingControl } from "@/composables/useBlockingControl";
import { useInstanceStore } from "@/stores/instanceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import PiholeApiService from "@/services/piholeApi";

vi.mock("@/services/piholeApi", () => ({
  default: {
    getSummary: vi.fn().mockResolvedValue({ status: "enabled" }),
    enableBlocking: vi.fn(),
    disableBlocking: vi.fn(),
    errorMessage: (err: unknown) => (err as Error).message,
  },
}));

async function twoInstances() {
  const store = useInstanceStore();
  store.addInstance({ name: "A", url: "http://pi.a", apiToken: "t" });
  store.addInstance({ name: "B", url: "http://pi.b", apiToken: "t" });
  await flushPromises();
  return useNotificationStore();
}

describe("useBlockingControl bulk actions", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("warns and names the failed instance on partial failure", async () => {
    const notifications = await twoInstances();
    vi.mocked(PiholeApiService.enableBlocking)
      .mockResolvedValueOnce({ status: "enabled" })
      .mockRejectedValueOnce(new Error("boom"));
    await useBlockingControl().enableAll();
    expect(notifications.toasts.map((t) => t.type)).toEqual(["warning"]);
    expect(notifications.toasts[0].message).toBe(
      "Blocking enabled on 1 of 2 instances. Failed: B (boom)",
    );
  });

  it("names skipped instances", async () => {
    const notifications = await twoInstances();
    useInstanceStore().instances[1].status = "offline";
    vi.mocked(PiholeApiService.disableBlocking).mockResolvedValue({
      status: "disabled",
    });
    await useBlockingControl().disableAll(300);
    expect(notifications.toasts[0].message).toBe(
      "Blocking disabled for 300s on 1 of 2 instances. Skipped (offline): B",
    );
  });

  it("reports success when every instance succeeds", async () => {
    const notifications = await twoInstances();
    vi.mocked(PiholeApiService.enableBlocking).mockResolvedValue({
      status: "enabled",
    });
    await useBlockingControl().enableAll();
    expect(notifications.toasts.map((t) => t.type)).toEqual(["success"]);
  });
});
