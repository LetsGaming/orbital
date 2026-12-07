import { describe, it, expect, vi } from "vitest";
import axios, { type AxiosInstance } from "axios";
import PiholeApiService, {
  errorMessage,
  ensureV6Session,
} from "@/services/piholeApi";
import { LEGACY_V5_MESSAGE, type PiholeInstance } from "@/types/instance";

vi.mock("axios");

const inst: PiholeInstance = {
  id: "test",
  name: "Test",
  url: "http://pi.hole",
  apiToken: "test-token",
  status: "online",
  addedAt: "",
};

const AUTH = { session: { sid: "sid-abc", valid: true } };
const SUMMARY = {
  queries: {
    total: 9492,
    blocked: 659,
    percent_blocked: 6.94,
    forwarded: 1624,
    cached: 6721,
  },
  clients: { active: 18, total: 18 },
  gravity: { domains_being_blocked: 1950125, last_update: 1774168828 },
};
const BLOCKING = { blocking: "enabled" };

/** `get` answers by URL; any URL not listed answers with an empty body. */
function mockCreate(
  get: Record<string, unknown> = {},
  postResponse: unknown = {},
) {
  const mockGet = vi.fn((url: string) =>
    Promise.resolve({ data: get[url] ?? {} }),
  );
  const mockPost = vi.fn((url: string, ..._rest: unknown[]) =>
    Promise.resolve({ data: url === "/api/auth" ? AUTH : postResponse }),
  );
  const mockDelete = vi.fn().mockResolvedValue({ data: {}, status: 204 });
  vi.mocked(axios.create).mockReturnValue({
    get: mockGet,
    post: mockPost,
    delete: mockDelete,
    interceptors: { request: { use: vi.fn() } },
  } as unknown as AxiosInstance);
  return { mockGet, mockPost, mockDelete };
}

const SUMMARY_ROUTES = {
  "/api/stats/summary": SUMMARY,
  "/api/dns/blocking": BLOCKING,
};

function mockNetworkError(message: string) {
  vi.mocked(axios.create).mockReturnValue({
    get: vi.fn().mockRejectedValue(new Error(message)),
    post: vi.fn().mockResolvedValue({ data: AUTH }),
    interceptors: { request: { use: vi.fn() } },
  } as unknown as AxiosInstance);
}

describe("ensureV6Session with a legacy instance", () => {
  it("refuses to log in with a legacy token", async () => {
    const { mockPost } = mockCreate();
    await expect(
      ensureV6Session({ ...inst, legacyV5: true }),
    ).rejects.toThrow(LEGACY_V5_MESSAGE);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("refuses even when a session is cached", async () => {
    mockCreate();
    await ensureV6Session(inst);
    await expect(
      ensureV6Session({ ...inst, legacyV5: true }),
    ).rejects.toThrow(LEGACY_V5_MESSAGE);
  });

  it("sends no request for a legacy instance", async () => {
    const { mockGet, mockPost } = mockCreate(SUMMARY_ROUTES);
    const result = await PiholeApiService.testConnection({
      ...inst,
      legacyV5: true,
    });
    expect(result).toMatchObject({ ok: false, message: LEGACY_V5_MESSAGE });
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });
});

describe("PiholeApiService.getSummary", () => {
  it("logs in with the password and maps the response", async () => {
    const { mockGet, mockPost } = mockCreate(SUMMARY_ROUTES);
    const result = await PiholeApiService.getSummary(inst);
    expect(mockPost).toHaveBeenCalledWith("/api/auth", {
      password: "test-token",
    });
    expect(mockGet).toHaveBeenCalledWith("/api/stats/summary");
    expect(result.status).toBe("enabled");
    expect(result.dns_queries_today).toBe(9492);
    expect(result.ads_blocked_today).toBe(659);
    expect(result.unique_clients).toBe(18);
    expect(result.domains_being_blocked).toBe(1950125);
    expect(result.gravity_last_updated?.absolute).toBe(1774168828);
  });

  it("propagates network errors", async () => {
    mockNetworkError("Network Error");
    await expect(PiholeApiService.getSummary(inst)).rejects.toThrow(
      "Network Error",
    );
  });
});

describe("PiholeApiService.getStatus", () => {
  it("calls the blocking endpoint", async () => {
    const { mockGet } = mockCreate(SUMMARY_ROUTES);
    const result = await PiholeApiService.getStatus(inst);
    expect(mockGet).toHaveBeenCalledWith("/api/dns/blocking");
    expect(result.status).toBe("enabled");
  });
});

describe("PiholeApiService.getQueryLog", () => {
  it("returns mapped entries", async () => {
    mockCreate({
      "/api/queries": {
        queries: [
          {
            time: 1700000000,
            type: "A",
            domain: "example.com",
            status: "FORWARDED",
            client: { ip: "192.168.1.1" },
          },
          {
            time: 1700000001,
            type: "AAAA",
            domain: "blocked.com",
            status: "GRAVITY",
            client: { ip: "192.168.1.2" },
          },
        ],
      },
    });
    const result = await PiholeApiService.getQueryLog(inst, 100);
    expect(result).toHaveLength(2);
    expect(result[0].domain).toBe("example.com");
    expect(result[1].status).toBe("blocked");
  });
});

describe("PiholeApiService.getAdlists", () => {
  it("returns adlist array", async () => {
    mockCreate({
      "/api/lists": {
        lists: [
          { id: 1, address: "https://example.com/list.txt", enabled: true },
        ],
      },
    });
    const result = await PiholeApiService.getAdlists(inst);
    expect(result[0].address).toBe("https://example.com/list.txt");
    expect(result[0].enabled).toBe(1);
  });
});

describe("PiholeApiService.addAdlist", () => {
  it("posts the list", async () => {
    const { mockPost } = mockCreate();
    await PiholeApiService.addAdlist(
      inst,
      "https://new.list/hosts.txt",
      "My list",
    );
    expect(mockPost).toHaveBeenCalledWith(
      "/api/lists",
      {
        address: "https://new.list/hosts.txt",
        comment: "My list",
        enabled: true,
      },
      { params: { type: "block" } },
    );
  });

  it("throws on an error body", async () => {
    mockCreate({}, { error: { message: "Already exists" } });
    await expect(
      PiholeApiService.addAdlist(inst, "http://dupe.com", ""),
    ).rejects.toThrow("Already exists");
  });
});

describe("PiholeApiService.removeAdlist", () => {
  it("deletes the matching list", async () => {
    const { mockDelete } = mockCreate();
    await PiholeApiService.removeAdlist(inst, "https://old.list/hosts.txt");
    expect(mockDelete).toHaveBeenCalledWith(
      "/api/lists/https%3A%2F%2Fold.list%2Fhosts.txt",
      { params: { type: "block" } },
    );
  });
});

describe("PiholeApiService.getList", () => {
  it("fetches blacklist", async () => {
    mockCreate({
      "/api/domains/deny/exact": {
        domains: [{ id: 1, domain: "evil.com", enabled: true, comment: "" }],
      },
    });
    const result = await PiholeApiService.getList(inst, "black");
    expect(result[0].domain).toBe("evil.com");
  });
});

describe("PiholeApiService.addToList", () => {
  it("adds domain to whitelist", async () => {
    const { mockPost } = mockCreate();
    await PiholeApiService.addToList(
      inst,
      "white",
      "safe.example.com",
      "always allow",
    );
    expect(mockPost).toHaveBeenCalledWith("/api/domains/allow/exact", {
      domain: "safe.example.com",
      comment: "always allow",
      enabled: true,
    });
  });
});

describe("PiholeApiService.removeFromList", () => {
  it("removes domain from blacklist", async () => {
    const { mockDelete } = mockCreate();
    await PiholeApiService.removeFromList(inst, "black", "bad.com");
    expect(mockDelete).toHaveBeenCalledWith(
      "/api/domains/deny/exact/bad.com",
    );
  });
});

describe("PiholeApiService.testConnection", () => {
  it("returns ok=true on valid response", async () => {
    mockCreate(SUMMARY_ROUTES);
    const r = await PiholeApiService.testConnection(inst);
    expect(r.ok).toBe(true);
    expect(r.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("returns ok=false on an unexpected response", async () => {
    mockCreate({ "/api/stats/summary": { something: "else" } });
    const r = await PiholeApiService.testConnection(inst);
    expect(r).toMatchObject({
      ok: false,
      message: "Connected but invalid response",
    });
  });

  it("returns ok=false on network error", async () => {
    mockNetworkError("ECONNREFUSED");
    const r = await PiholeApiService.testConnection(inst);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("ECONNREFUSED");
  });
});

describe("PiholeApiService.formatUptime", () => {
  it("formats days hours minutes", () =>
    expect(PiholeApiService.formatUptime(90061)).toBe("1d 1h 1m"));
  it("formats only minutes", () =>
    expect(PiholeApiService.formatUptime(300)).toBe("5m"));
  it("returns <1m for tiny values", () =>
    expect(PiholeApiService.formatUptime(30)).toBe("<1m"));
  it("returns null for null", () =>
    expect(PiholeApiService.formatUptime(null)).toBeNull());
});

describe("PiholeApiService.getVersions", () => {
  it("returns version data", async () => {
    mockCreate({
      "/api/info/version": {
        version: { core: { local: { version: "v6.0.5" } } },
      },
    });
    const r = await PiholeApiService.getVersions(inst);
    expect(r.core_current).toBe("v6.0.5");
  });
});

describe("PiholeApiService.getOverTimeData", () => {
  it("returns domains and ads", async () => {
    mockCreate({
      "/api/history": {
        history: [{ timestamp: 1700000000, total: 42, blocked: 5 }],
      },
    });
    const r = await PiholeApiService.getOverTimeData(inst);
    expect(r.domains).toEqual({ "1700000000": 42 });
    expect(r.ads).toEqual({ "1700000000": 5 });
  });

  it("returns empty objects when absent", async () => {
    mockCreate();
    const r = await PiholeApiService.getOverTimeData(inst);
    expect(r.domains).toEqual({});
  });
});

describe("errorMessage", () => {
  it("extracts nested error message", () =>
    expect(
      errorMessage({
        response: { data: { error: { message: "Unauthorized" } } },
      }),
    ).toBe("Unauthorized"));
  it("extracts top-level data message", () =>
    expect(errorMessage({ response: { data: { message: "Not found" } } })).toBe(
      "Not found",
    ));
  it("falls back to err.message", () =>
    expect(errorMessage(new Error("went wrong"))).toBe("went wrong"));
  it("returns Unknown error as last resort", () =>
    expect(errorMessage(null)).toBe("Unknown error"));
});

describe("blocking answers", () => {
  const page = "<html>Sign in</html>";

  it.each([page, {}, { blocking: "unknown" }])(
    "rejects %j for every blocking call",
    async (answer) => {
      mockCreate(
        { "/api/stats/summary": SUMMARY, "/api/dns/blocking": answer },
        answer,
      );
      for (const call of [
        () => PiholeApiService.getStatus(inst),
        () => PiholeApiService.getSummary(inst),
        () => PiholeApiService.enableBlocking(inst),
        () => PiholeApiService.disableBlocking(inst),
      ]) {
        await expect(call()).rejects.toThrow("Unexpected response");
      }
    },
  );
});

describe("getList", () => {
  it("keeps date_added", async () => {
    mockCreate({
      "/api/domains/deny/exact": {
        domains: [
          { id: 1, domain: "a.com", enabled: true, date_added: 1700000000 },
        ],
      },
    });
    const [entry] = await PiholeApiService.getList(inst, "black");
    expect(entry.date_added).toBe(1700000000);
  });
});
