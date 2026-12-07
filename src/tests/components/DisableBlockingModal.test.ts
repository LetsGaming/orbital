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
