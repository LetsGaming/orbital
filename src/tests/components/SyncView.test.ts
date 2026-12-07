import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import SyncView from "@/views/SyncView.vue";
import { useInstanceStore } from "@/stores/instanceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { planSync, applySync } from "@/services/syncService";
import type { SyncChange, TargetPlan } from "@/services/syncService";
import type { PiholeInstance } from "@/types/instance";

vi.mock("@/services/syncService", () => ({
  planSync: vi.fn(),
  applySync: vi.fn(),
}));

vi.mock("@/services/piholeApi", () => ({
  default: {
    getSummary: vi.fn().mockResolvedValue({ status: "enabled" }),
    endSession: vi.fn(),
    errorMessage: (e: unknown) => (e as Error)?.message ?? "Error",
  },
}));

const instance = (id: string): PiholeInstance => ({
  id,
  name: `Pi ${id}`,
  url: `http://${id}.invalid`,
  apiToken: `pw-${id}`,
  status: "online",
  addedAt: "2026-01-01T00:00:00.000Z",
});

const item = (key: string) => ({ key, enabled: true, comment: "" });

const plan = (change: Partial<SyncChange> = {}): TargetPlan[] => [
  {
    targetId: "b",
    targetName: "Pi b",
    changes: [
      {
        category: "black",
        add: [item("added.example")],
        update: [],
        remove: [],
        unchanged: 0,
        emptySource: false,
        ...change,
      },
    ],
  },
];

const removal = { remove: [item("gone.example")] };

function button(wrapper: VueWrapper, text: string) {
  return wrapper.findAll("button").find((b) => b.text().includes(text));
}

const applyButton = (wrapper: VueWrapper) =>
  wrapper.find('[data-testid="apply"]');

async function setup() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useInstanceStore();
  store.instances = [instance("a"), instance("b"), instance("c")];
  const wrapper = mount(SyncView, {
    global: {
      plugins: [pinia],
      stubs: { PageHeader: true, EmptyState: true },
    },
  });
  const [source, targets] = wrapper.findAll(".instance-grid");
  await source.findAll("button")[0].trigger("click");
  await targets.findAll("button")[0].trigger("click");
  return { wrapper, store };
}

async function preview(wrapper: VueWrapper) {
  await button(wrapper, "Preview changes")!.trigger("click");
  await flushPromises();
}

const overwrite = (wrapper: VueWrapper) =>
  wrapper.find(".mode-btn-danger").trigger("click");

describe("SyncView", () => {
  beforeEach(() => {
    vi.mocked(planSync).mockResolvedValue(plan());
    vi.mocked(applySync).mockResolvedValue([]);
  });

  it("plans without applying", async () => {
    const { wrapper } = await setup();
    await preview(wrapper);

    expect(planSync).toHaveBeenCalledTimes(1);
    expect(applySync).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("added.example");
    expect(wrapper.text()).toContain("1 to add");
    expect(wrapper.text()).toContain("default group");
  });

  it("applies the previewed plan once", async () => {
    const { wrapper } = await setup();
    await preview(wrapper);

    const apply = applyButton(wrapper).element as HTMLButtonElement;
    apply.click();
    apply.click();
    await flushPromises();

    expect(applySync).toHaveBeenCalledTimes(1);
    expect(vi.mocked(applySync).mock.calls[0][0]).toEqual(plan());
    expect(applyButton(wrapper).exists()).toBe(false);
  });

  it("shows removed names and marks Apply as dangerous", async () => {
    vi.mocked(planSync).mockResolvedValue(plan(removal));
    const { wrapper } = await setup();
    await overwrite(wrapper);
    await preview(wrapper);

    expect(wrapper.find(".preview-remove").text()).toContain("gone.example");
    expect(wrapper.find(".preview-remove").element.closest("details")).toBe(
      null,
    );
    expect(applyButton(wrapper).classes()).toContain("btn-danger");
  });

  it("shows read errors", async () => {
    vi.mocked(planSync).mockResolvedValue(
      plan({ add: [], error: "Failed to read from target: boom" }),
    );
    const { wrapper } = await setup();
    await preview(wrapper);

    expect(wrapper.text()).toContain("Failed to read from target: boom");
    expect(applyButton(wrapper).attributes("disabled")).toBeDefined();
  });

  it("requires an acknowledgement before emptying a list", async () => {
    vi.mocked(planSync).mockResolvedValue(
      plan({ ...removal, add: [], emptySource: true }),
    );
    const { wrapper } = await setup();
    await overwrite(wrapper);
    await preview(wrapper);

    expect(applyButton(wrapper).attributes("disabled")).toBeDefined();
    await applyButton(wrapper).trigger("click");
    await (wrapper.vm as unknown as { apply(): Promise<void> }).apply();
    expect(applySync).not.toHaveBeenCalled();

    await wrapper.find('[data-testid="ack-empty"]').setValue(true);
    await applyButton(wrapper).trigger("click");
    await flushPromises();
    expect(applySync).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "source",
      (w: VueWrapper) =>
        w.findAll(".instance-grid")[0].findAll("button")[2].trigger("click"),
    ],
    [
      "target",
      (w: VueWrapper) =>
        w.findAll(".instance-grid")[1].findAll("button")[1].trigger("click"),
    ],
    [
      "category",
      (w: VueWrapper) =>
        w.find(".category-toggle input").trigger("change"),
    ],
    ["mode", overwrite],
  ])("discards the plan when the %s changes", async (_name, change) => {
    const { wrapper } = await setup();
    await preview(wrapper);
    expect(applyButton(wrapper).exists()).toBe(true);

    await change(wrapper);

    expect(applyButton(wrapper).exists()).toBe(false);
  });

  it("ignores a plan that arrives after the selection changed", async () => {
    let resolve!: (plans: TargetPlan[]) => void;
    vi.mocked(planSync).mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const { wrapper } = await setup();
    await preview(wrapper);

    await overwrite(wrapper);
    resolve(plan());
    await flushPromises();

    expect(applyButton(wrapper).exists()).toBe(false);
    expect(
      button(wrapper, "Preview changes")!.attributes("disabled"),
    ).toBeUndefined();
  });

  it.each([
    ["source url", "a", { url: "http://other.invalid" }],
    ["source password", "a", { apiToken: "new" }],
    ["target url", "b", { url: "http://other.invalid" }],
    ["target password", "b", { apiToken: "new" }],
    ["source removal", "a", null],
    ["target removal", "b", null],
  ])("refuses to apply after a %s change", async (_name, id, updates) => {
    const { wrapper, store } = await setup();
    await preview(wrapper);

    if (updates) store.updateInstance(id, updates);
    else store.removeInstance(id);
    await flushPromises();
    await applyButton(wrapper).trigger("click");
    await flushPromises();

    expect(applySync).not.toHaveBeenCalled();
    expect(applyButton(wrapper).exists()).toBe(false);
    expect(useNotificationStore().toasts.map((t) => t.type)).toContain(
      "warning",
    );
  });

  it("describes each mode truthfully", async () => {
    const { wrapper } = await setup();
    expect(wrapper.text()).toContain("Merge only adds");

    await overwrite(wrapper);

    expect(wrapper.text().toLowerCase()).not.toContain("never removed");
    expect(wrapper.text()).toContain(
      "Existing entries are updated, and entries missing on the source are deleted",
    );
  });
});
