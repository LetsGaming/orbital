import { describe, it, expect } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import DocsView from "@/views/DocsView.vue";

const SECTIONS = [
  "getting-started",
  "dashboard",
  "query-log",
  "block-lists",
  "sync",
  "statistics",
  "hardware",
  "deployment",
  "api-compatibility",
  "troubleshooting",
  "architecture",
];

describe("DocsView", () => {
  it("renders the file of every section", async () => {
    const wrapper = mount(DocsView, {
      global: { stubs: { PageHeader: true } },
    });
    await flushPromises();

    const rendered = wrapper.findAll(".docs-section");
    expect(rendered.map((s) => s.attributes("id"))).toEqual(SECTIONS);
    for (const section of rendered) {
      expect(section.find("h1").exists()).toBe(true);
      expect(section.text()).not.toContain("not found");
    }
  });
});
