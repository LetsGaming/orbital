/**
 * Component Tests — SettingsView (refactored)
 *
 * SettingsView now delegates add/edit logic to InstanceForm component.
 * These tests verify view-level state: instance list rendering, quick
 * test, export/import hooks, app settings, danger zone.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import SettingsView from "@/views/SettingsView.vue";
import InstanceForm from "@/components/settings/InstanceForm.vue";
import { useInstanceStore } from "@/stores/instanceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { useAppSettings } from "@/composables/useAppSettings";
import PiholeApiService from "@/services/piholeApi";

vi.mock("@/services/piholeApi", () => ({
  default: {
    getSummary: vi.fn().mockResolvedValue({ status: "enabled" }),
    testConnection: vi.fn().mockResolvedValue({
      ok: true,
      message: "Connection successful",
      latencyMs: 12,
    }),
    endSession: vi.fn(),
    errorMessage: (e: unknown) => (e as Error)?.message ?? "Error",
  },
}));

const STUBS = {
  "ion-page": { template: '<div class="ion-page"><slot /></div>' },
  "ion-header": { template: "<div><slot /></div>" },
  "ion-toolbar": { template: "<div><slot /></div>" },
  "ion-content": { template: '<div class="ion-content"><slot /></div>' },
  "ion-buttons": { template: "<div><slot /></div>" },
  "ion-menu-button": { template: "<button />" },
  "ion-icon": { template: "<span />" },
  "ion-alert": {
    template: '<div v-if="isOpen" class="ion-alert"></div>',
    props: ["isOpen", "header", "message", "buttons"],
    emits: ["did-dismiss"],
  },
  PageHeader: { template: '<div><slot name="actions" /></div>' },
  EmptyState: {
    template: '<div class="empty-state"><slot /></div>',
    props: ["icon", "title", "subtitle"],
  },
  InstanceForm: {
    template: '<div class="instance-form" />',
    props: ["isOpen", "editing"],
    emits: ["close", "save"],
  },
};

const STUBS_FORM = {
  "ion-modal": { template: "<div><slot /></div>" },
  "ion-icon": { template: "<span />" },
};

function createWrapper() {
  const pinia = createPinia();
  setActivePinia(pinia);
  return mount(SettingsView, { global: { plugins: [pinia], stubs: STUBS } });
}

describe("SettingsView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    useAppSettings().reset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ─── Empty state ──────────────────────────────────────────────────────────
  it("shows empty state when no instances", async () => {
    const w = createWrapper();
    await w.vm.$nextTick();
    expect(w.find(".empty-state").exists()).toBe(true);
  });

  // ─── showForm / openAdd ───────────────────────────────────────────────────
  it("showForm starts as false", () => {
    const w = createWrapper();
    expect(w.vm.showForm).toBe(false);
  });

  it("openAdd sets showForm to true", () => {
    const w = createWrapper();
    w.vm.openAdd();
    expect(w.vm.showForm).toBe(true);
  });

  it("openAdd clears editingInstance", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance({
      name: "Existing",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    w.vm.editingInstance = store.instances[0];
    w.vm.openAdd();
    expect(w.vm.editingInstance).toBeNull();
  });

  // ─── openEdit ─────────────────────────────────────────────────────────────
  it("openEdit sets editingInstance and opens form", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance({
      name: "My Pi",
      url: "http://pi.local",
      apiToken: "tok",
    });
    const inst = store.instances[0];
    w.vm.openEdit(inst);
    expect(w.vm.editingInstance).toBe(inst);
    expect(w.vm.showForm).toBe(true);
  });

  // ─── closeForm ────────────────────────────────────────────────────────────
  it("closeForm hides form and clears editingInstance", () => {
    const w = createWrapper();
    w.vm.showForm = true;
    w.vm.closeForm();
    expect(w.vm.showForm).toBe(false);
    expect(w.vm.editingInstance).toBeNull();
  });

  // ─── handleSave (add) ─────────────────────────────────────────────────────
  it("handleSave with null editingId adds a new instance", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    w.vm.handleSave(
      {
        name: "New Pi",
        url: "http://new.pi",
        apiToken: "tok",
      },
      null,
    );
    expect(store.instances).toHaveLength(1);
    expect(store.instances[0].name).toBe("New Pi");
  });

  it("handleSave with editingId updates existing instance", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance({
      name: "Old",
      url: "http://old.pi",
      apiToken: "tok",
    });
    const id = store.instances[0].id;
    w.vm.handleSave(
      {
        name: "Updated",
        url: "http://old.pi",
        apiToken: "tok",
      },
      id,
    );
    expect(store.instances[0].name).toBe("Updated");
  });

  it("handleSave closes the form", () => {
    const w = createWrapper();
    w.vm.showForm = true;
    w.vm.handleSave(
      { name: "Pi", url: "http://pi.hole", apiToken: "tok" },
      null,
    );
    expect(w.vm.showForm).toBe(false);
  });

  it("handleSave shows success notification", () => {
    const w = createWrapper();
    const notif = useNotificationStore();
    const spy = vi.spyOn(notif, "success");
    w.vm.handleSave(
      { name: "Pi X", url: "http://pi.x", apiToken: "tok" },
      null,
    );
    expect(spy).toHaveBeenCalled();
  });

  // ─── confirmRemove / pendingRemove ────────────────────────────────────────
  it("confirmRemove sets pendingRemove and opens alert", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance({
      name: "To Remove",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    const inst = store.instances[0];
    w.vm.confirmRemove(inst);
    expect(w.vm.pendingRemove).toStrictEqual(inst);
    expect(w.vm.showRemoveAlert).toBe(true);
  });

  // ─── runQuickTest ─────────────────────────────────────────────────────────
  it("runQuickTest shows success notification on ok:true", async () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance({
      name: "Pi",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    const notif = useNotificationStore();
    const spy = vi.spyOn(notif, "success");
    await w.vm.runQuickTest(store.instances[0]);
    expect(spy).toHaveBeenCalled();
  });

  // ─── App settings ─────────────────────────────────────────────────────────
  it("settings object is available from useAppSettings", () => {
    const w = createWrapper();
    expect(w.vm.settings).toBeDefined();
    expect(typeof w.vm.settings.pollInterval).toBe("number");
  });

  it("save() persists settings to localStorage", () => {
    const w = createWrapper();
    w.vm.settings.pollInterval = 60000;
    w.vm.save();
    const saved = JSON.parse(
      localStorage.getItem("orbital_app_settings") ?? "{}",
    );
    expect(saved.pollInterval).toBe(60000);
  });

  // ─── clearAll ─────────────────────────────────────────────────────────────
  it("clearAll removes all instances after confirm", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance({
      name: "A",
      url: "http://a.local",
      apiToken: "tok",
    });
    store.addInstance({
      name: "B",
      url: "http://b.local",
      apiToken: "tok",
    });
    // Mock confirm to return true
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
    w.vm.clearAll();
    expect(store.instances).toHaveLength(0);
  });

  it("clearAll does nothing if confirm returns false", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance({
      name: "Keep",
      url: "http://pi.hole",
      apiToken: "tok",
    });
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(false));
    w.vm.clearAll();
    expect(store.instances).toHaveLength(1);
  });

  // ─── InstanceForm ─────────────────────────────────────────────────────────
  it("InstanceForm does not offer a legacy token for reuse", () => {
    const w = mount(InstanceForm, {
      props: {
        isOpen: true,
        editing: {
          id: "a",
          name: "A",
          url: "http://a",
          apiToken: "v5-token",
          legacyV5: true,
          status: "offline" as const,
          addedAt: "",
        },
      },
      global: { stubs: STUBS_FORM },
    });
    const password = w.find('input[type="password"]');
    expect((password.element as HTMLInputElement).value).toBe("");
  });

  // ─── importConfig ─────────────────────────────────────────────────────────
  it("importConfig flags v5 and unversioned entries as legacy", async () => {
    const w = createWrapper();
    const store = useInstanceStore();
    const entry = (name: string, extra: Record<string, unknown>) => ({
      name,
      url: `http://${name}.local`,
      apiToken: "tok",
      ...extra,
    });
    const file = new File(
      [
        JSON.stringify({
          instances: [
            entry("old", { apiVersion: "v5" }),
            entry("unversioned", {}),
            entry("six", { apiVersion: "v6" }),
            entry("current", { legacyV5: false }),
          ],
        }),
      ],
      "config.json",
    );
    w.vm.importConfig({ target: { files: [file], value: "" } } as never);
    await vi.waitFor(() => expect(store.instances).toHaveLength(4));
    expect(store.instances.map((i) => i.legacyV5)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  const importText = async (
    w: ReturnType<typeof createWrapper>,
    text: string,
  ) => {
    const notify = useNotificationStore();
    const ok = vi.spyOn(notify, "success");
    const fail = vi.spyOn(notify, "error");
    const file = new File([text], "config.json");
    w.vm.importConfig({ target: { files: [file], value: "" } } as never);
    await vi.waitFor(() =>
      expect(ok.mock.calls.length + fail.mock.calls.length).toBe(1),
    );
    return { ok, fail };
  };

  const six = (name: string, url: string) => ({
    name,
    url,
    apiToken: "pw",
    legacyV5: false,
  });

  it("one bad entry imports nothing", async () => {
    const w = createWrapper();
    const { fail } = await importText(
      w,
      JSON.stringify({
        instances: [
          six("good", "http://good.local"),
          six("bad", "file:///etc/passwd"),
        ],
        settings: { pollInterval: 60000 },
      }),
    );
    expect(fail).toHaveBeenCalledWith(
      expect.stringContaining("Import failed"),
    );
    expect(useInstanceStore().instances).toHaveLength(0);
    expect(w.vm.settings.pollInterval).toBe(30000);
    expect(localStorage.getItem("orbital_app_settings")).toBeNull();
  });

  it("skips and counts duplicate URLs, and saves known settings", async () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance(six("here", "http://a.local"));
    const { ok } = await importText(
      w,
      JSON.stringify({
        instances: [
          six("same", "http://A.local/"),
          six("new", "http://b.local"),
          six("twice", "http://b.local/"),
        ],
        settings: { pollInterval: 60000, queryLogLimit: 5 },
      }),
    );
    expect(store.instances.map((i) => i.name)).toEqual(["here", "new"]);
    expect(ok).toHaveBeenCalledWith(
      "Imported 1 instance, skipped 2 duplicates",
    );
    expect(
      JSON.parse(localStorage.getItem("orbital_app_settings") ?? ""),
    ).toEqual({
      pollInterval: 60000,
      logRefreshInterval: 5000,
      defaultDisableDuration: 0,
    });
  });

  it("clearAll resets settings and ends sessions", () => {
    const w = createWrapper();
    const store = useInstanceStore();
    store.addInstance(six("A", "http://a.local"));
    store.addInstance(six("B", "http://b.local"));
    w.vm.settings.pollInterval = 60000;
    w.vm.save();
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
    w.vm.clearAll();
    expect(PiholeApiService.endSession).toHaveBeenCalledTimes(2);
    expect(w.vm.settings.pollInterval).toBe(30000);
    expect(localStorage.getItem("orbital_app_settings")).toBeNull();
  });

  it.each([true, false])(
    "export warns about passwords before it downloads (accept=%s)",
    (accept) => {
      const w = createWrapper();
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});
      const confirm = vi.fn((_message: string) => {
        expect(click).not.toHaveBeenCalled();
        return accept;
      });
      vi.stubGlobal("confirm", confirm);
      w.vm.exportConfig();
      expect(confirm.mock.calls[0][0]).toMatch(/passwords/i);
      expect(click).toHaveBeenCalledTimes(accept ? 1 : 0);
    },
  );
});
