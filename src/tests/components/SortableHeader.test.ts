import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import SortableHeader from "@/components/ui/SortableHeader.vue";
import { useMultiSort } from "@/composables/useMultiSort";

describe("SortableHeader keyboard access", () => {
  it.each(["Enter", " "])("toggles the sort on key %j", async (key) => {
    const sort = useMultiSort();
    const w = mount(SortableHeader, { props: { col: "domain", sort } });
    expect(w.attributes("tabindex")).toBe("0");
    await w.trigger("keydown", { key });
    expect(sort.levelFor("domain")).toBeDefined();
    expect(w.emitted("sort-changed")).toHaveLength(1);
  });
});
