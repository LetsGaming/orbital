import { describe, it, expect } from "vitest";
import { parseConfig, urlKey } from "@/services/configFile";

const entry = (extra: Record<string, unknown> = {}) => ({
  name: "A",
  url: "http://a.local",
  apiToken: "pw",
  ...extra,
});
const file = (instances: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ instances, ...extra });

describe("parseConfig", () => {
  it("returns only the known instance fields", () => {
    const { instances } = parseConfig(
      file([entry({ url: " https://a.local/ ", id: "x", legacyV5: false })]),
    );
    expect(instances).toEqual([
      {
        name: "A",
        url: "https://a.local",
        apiToken: "pw",
        legacyV5: false,
      },
    ]);
  });

  it.each([
    [{ apiVersion: "v5" }, true],
    [{ apiVersion: "v5", legacyV5: false }, true],
    [{}, true],
    [{ legacyV5: "false" }, true],
    [{ legacyV5: false }, false],
    [{ apiVersion: "v6" }, false],
  ])("classifies %j as legacy=%s", (extra, legacy) => {
    expect(parseConfig(file([entry(extra)])).instances[0].legacyV5).toBe(
      legacy,
    );
  });

  it.each([
    "not json{",
    "null",
    "[]",
    "{}",
    file("nope"),
    file([null]),
    file([entry(), entry({ name: "" })]),
    file([entry({ name: 5 })]),
    file([entry({ url: undefined })]),
    file([entry({ url: "pi.hole" })]),
    file([entry({ url: "javascript:alert(1)" })]),
    file([entry({ url: "ftp://a.local" })]),
    file([entry({ apiToken: undefined })]),
    file([], { settings: "fast" }),
  ])("throws on %s", (text) => {
    expect(() => parseConfig(text)).toThrow();
  });

  it("drops unknown settings keys and values the selects do not offer", () => {
    const { settings } = parseConfig(
      file([], {
        settings: {
          pollInterval: 60000,
          logRefreshInterval: 1,
          defaultDisableDuration: "300",
          queryLogLimit: 100,
          extra: true,
        },
      }),
    );
    expect(settings).toEqual({ pollInterval: 60000 });
  });

  it("matches URLs that differ only in case or trailing slash", () => {
    expect(urlKey("HTTP://Pi.Hole:80/")).toBe(urlKey("http://pi.hole"));
    expect(urlKey("http://pi.hole/a")).not.toBe(urlKey("http://pi.hole/b"));
  });
});
