import { describe, it, expect, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import DisableBlockingModal from "@/components/dashboard/DisableBlockingModal.vue";
import { useAppSettings } from "@/composables/useAppSettings";

const stubs = { "ion-modal": { template: "<div><slot /></div>" } };
const select = (w: ReturnType<typeof mount>) =>
  w.find("select").element as HTMLSelectElement;

describe("DisableBlockingModal", () => {
  beforeEach(() => useAppSettings().reset());

  it("starts at the default disable duration each time it opens", async () => {
    const { settings } = useAppSettings();
    settings.defaultDisableDuration = 300;
    const w = mount(DisableBlockingModal, {
      props: { isOpen: false },
      global: { stubs },
    });
    await w.setProps({ isOpen: true });
    expect(select(w).value).toBe("300");

    await w.find("select").setValue("60");
    await w.setProps({ isOpen: false });
    settings.defaultDisableDuration = 600;
    await w.setProps({ isOpen: true });
    expect(select(w).value).toBe("600");
  });
});

describe("DisableBlockingModal wording", () => {
  it("states the count and that offline instances are skipped", () => {
    const w = mount(DisableBlockingModal, {
      props: { isOpen: true, targetCount: 2 },
      global: { stubs },
    });
    expect(w.text()).toContain(
      "disable ad blocking on 2 instances. Offline instances are skipped.",
    );
    expect(w.text()).not.toContain("online");
  });
});
