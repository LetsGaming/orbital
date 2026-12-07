import { describe, it, expect, vi, beforeEach } from "vitest";
import axios, { type AxiosInstance } from "axios";
import {
  planSync,
  applySync,
  type SyncCategory,
  type SyncMode,
} from "@/services/syncService";
import type { PiholeInstance } from "@/types/instance";

vi.mock("axios");

const instance = (id: string): PiholeInstance => ({
  id,
  name: id.toUpperCase(),
  url: `http://${id}.hole`,
  apiToken: "pw",
  status: "online",
  addedAt: "",
});
const src = instance("src");
const dst = instance("dst");

const entry = (domain: string, over: object = {}) => ({
  domain,
  enabled: true,
  comment: "",
  groups: [0],
  ...over,
});
const adlist = (address: string, over: object = {}) => ({
  address,
  enabled: true,
  comment: "",
  groups: [0],
  ...over,
});
const hosts = (...lines: unknown[]) => ({ config: { dns: { hosts: lines } } });

type Answer = (path: string) => unknown;
let reads: Record<string, Answer>;
let writes: string[];
let bodies: unknown[];
let writeAnswer: (call: string) => unknown;

const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status } });

function client(host: string): AxiosInstance {
  const write = async (method: string, path: string, body?: unknown) => {
    const call = `${method} ${host} ${decodeURIComponent(path)}`;
    writes.push(call);
    bodies.push(body);
    return { data: await writeAnswer(call) };
  };
  return {
    interceptors: { request: { use: vi.fn() } },
    get: async (path: string) => ({ data: await reads[host](path) }),
    post: async (path: string, body: unknown) =>
      path === "/api/auth"
        ? { data: { session: { sid: "sid" } } }
        : write("POST", path, body),
    put: (path: string, body?: unknown, config?: { params?: object }) =>
      write(
        "PUT",
        config?.params
          ? `${path}?${new URLSearchParams({ ...config.params })}`
          : path,
        body,
      ),
    delete: (path: string) => write("DELETE", path),
  } as unknown as AxiosInstance;
}

function hostOf(baseURL: string): string {
  const url = baseURL.startsWith("/pihole-proxy/")
    ? atob(baseURL.split("/")[2].replace(/-/g, "+").replace(/_/g, "/"))
    : baseURL;
  return new URL(url).hostname.split(".")[0];
}

const answers =
  (data: { domains?: unknown[]; lists?: unknown[]; hosts?: unknown[] }) =>
  (path: string) => {
    if (path.startsWith("/api/domains")) return { domains: data.domains ?? [] };
    if (path.startsWith("/api/lists")) return { lists: data.lists ?? [] };
    return hosts(...(data.hosts ?? []));
  };

const fail = () => {
  throw new Error("timeout");
};

const plan = (categories: SyncCategory[], mode: SyncMode = "overwrite") =>
  planSync({ source: src, targets: [dst], categories, mode });

const change = async (category: SyncCategory, mode?: SyncMode) =>
  (await plan([category], mode))[0].changes[0];

const apply = async (categories: SyncCategory[]) =>
  (await applySync(await plan(categories), [dst], vi.fn()))[0];

beforeEach(() => {
  sessionStorage.clear();
  writes = [];
  bodies = [];
  writeAnswer = () => ({});
  reads = { src: answers({}), dst: answers({}) };
  vi.mocked(axios.create).mockImplementation((config) =>
    client(hostOf(config!.baseURL!)),
  );
});

const ALL: SyncCategory[] = [
  "adlists",
  "black",
  "white",
  "regex_black",
  "regex_white",
  "local_dns",
];

describe("planSync", () => {
  const full = {
    domains: [entry("a.com")],
    lists: [adlist("http://a")],
    hosts: ["10.0.0.1 a"],
  };

  const unusable: Array<[string, Answer]> = [
    ["a failed read", fail],
    ["HTML", () => "<html>login</html>"],
    ["a missing key", () => ({})],
    ["an empty body", () => undefined],
    [
      "wrong items",
      () => ({ domains: [{}], lists: [{}], ...hosts({ ip: "10.0.0.1" }) }),
    ],
    [
      "null items",
      () => ({ domains: [null], lists: [null], ...hosts(null) }),
    ],
  ];

  describe.each(["src", "dst"])("%s answers", (side) => {
    it.each(unusable)("%s: error and no changes", async (_name, answer) => {
      reads = { src: answers(full), dst: answers(full) };
      reads[side] = answer;
      const [{ changes }] = await plan(ALL);
      for (const c of changes) {
        expect(c.error, c.category).toBeDefined();
        expect([c.add, c.update, c.remove]).toEqual([[], [], []]);
        expect(c.emptySource).toBe(false);
      }
      expect(writes).toEqual([]);
    });
  });

  it("treats a session the server keeps rejecting as an error", async () => {
    reads.src = () => {
      throw httpError(401);
    };
    reads.dst = answers(full);
    const c = await change("local_dns");
    expect(c.error).toBeDefined();
    expect(c.remove).toEqual([]);
  });

  it("logs in again for local DNS after a 401", async () => {
    let calls = 0;
    reads.src = (path) => {
      if (calls++ === 0) throw httpError(401);
      return answers(full)(path);
    };
    const c = await change("local_dns");
    expect(c.error).toBeUndefined();
    expect(c.add.map((i) => i.key)).toEqual(["10.0.0.1 a"]);
  });

  it("sets emptySource when the source list is empty", async () => {
    reads.dst = answers({ domains: [entry("a.com"), entry("b.com")] });
    const c = await change("black");
    expect(c.emptySource).toBe(true);
    expect(c.remove).toHaveLength(2);
  });

  it("never removes in merge mode", async () => {
    reads.dst = answers(full);
    for (const category of ALL) {
      expect((await change(category, "merge")).remove).toEqual([]);
    }
  });

  it("keeps the disabled state and plans an update on mismatch", async () => {
    reads.src = answers({
      domains: [
        entry("new.com", { enabled: false }),
        entry("old.com", { enabled: false, comment: "c", groups: [7] }),
        entry("same.com"),
      ],
    });
    reads.dst = answers({
      domains: [entry("old.com", { groups: [0, 2] }), entry("same.com")],
    });
    const c = await change("black");
    expect(c.add).toEqual([
      { key: "new.com", enabled: false, comment: "" },
    ]);
    expect(c.update).toEqual([
      { key: "old.com", enabled: false, comment: "c", groups: [0, 2] },
    ]);
    expect(c.unchanged).toBe(1);
  });

  it("does not take allow lists for adlists", async () => {
    reads.src = answers({ lists: [adlist("http://ok", { type: "allow" })] });
    expect((await change("adlists")).add).toEqual([]);
  });

  it("treats a multi-hostname DNS line as one item", async () => {
    reads.src = answers({ hosts: ["10.0.0.1   a\tb"] });
    expect((await change("local_dns")).add.map((i) => i.key)).toEqual([
      "10.0.0.1 a b",
    ]);
  });

  it("matches DNS lines that differ only in spacing", async () => {
    reads.src = answers({ hosts: ["10.0.0.1 a"] });
    reads.dst = answers({ hosts: ["10.0.0.1  a"] });
    expect(await change("local_dns")).toMatchObject({
      add: [],
      remove: [],
      unchanged: 1,
    });
  });
});

describe("applySync", () => {
  it("marks the step as error on a DNS PUT network error", async () => {
    reads.src = answers({ hosts: ["10.0.0.1 a"] });
    writeAnswer = fail;
    const result = await apply(["local_dns"]);
    expect(result.ok).toBe(false);
    expect(result.steps[0]).toMatchObject({ status: "error" });
  });

  it("removes a DNS line exactly as the target stores it", async () => {
    reads.dst = answers({ hosts: ["10.0.0.9  old"] });
    await apply(["local_dns"]);
    expect(writes).toEqual([
      "DELETE dst /api/config/dns/hosts/10.0.0.9  old",
    ]);
  });

  it("runs adds and updates before removes", async () => {
    reads.src = answers({
      domains: [entry("new.com"), entry("upd.com", { enabled: false })],
    });
    reads.dst = answers({ domains: [entry("gone.com"), entry("upd.com")] });
    const result = await apply(["black"]);
    expect(writes).toEqual([
      "POST dst /api/domains/deny/exact",
      "PUT dst /api/domains/deny/exact/upd.com",
      "DELETE dst /api/domains/deny/exact/gone.com",
    ]);
    expect(bodies[1]).toEqual({ comment: "", enabled: false, groups: [0] });
    expect(result).toMatchObject({ ok: true });
    expect(result.steps[0]).toMatchObject({
      status: "done",
      added: 1,
      removed: 1,
    });
  });

  it("updates an adlist with type=block", async () => {
    reads.src = answers({ lists: [adlist("http://a", { enabled: false })] });
    reads.dst = answers({ lists: [adlist("http://a")] });
    await apply(["adlists"]);
    expect(writes).toEqual(["PUT dst /api/lists/http://a?type=block"]);
  });

  it.each([
    ["throws", fail],
    [
      "reports processed.errors",
      () => ({ processed: { errors: [{ error: "bad" }] } }),
    ],
    ["answers HTML", () => "<html></html>"],
  ])("skips removes after an add that %s", async (_name, answer) => {
    reads.src = answers({ domains: [entry("new.com")] });
    reads.dst = answers({ domains: [entry("gone.com")] });
    writeAnswer = answer;
    const result = await apply(["black"]);
    expect(writes).toEqual(["POST dst /api/domains/deny/exact"]);
    expect(result.ok).toBe(false);
    expect(result.steps[0].status).toBe("error");
  });

  it("reports a planned read error and writes nothing", async () => {
    reads.src = fail;
    reads.dst = answers({ domains: [entry("gone.com")] });
    const result = await apply(["black"]);
    expect(writes).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.steps[0].detail).toContain("source");
  });

  it("writes nothing for a target it was not given", async () => {
    reads.src = answers({ domains: [entry("new.com")] });
    const [result] = await applySync(await plan(["black"]), [], vi.fn());
    expect(writes).toEqual([]);
    expect(result.ok).toBe(false);
  });
});
