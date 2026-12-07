/**
 * Unit Tests — PiholeApiService (extended coverage)
 */

import { describe, it, expect, vi } from "vitest";
import axios, { type AxiosInstance } from "axios";
import PiholeApiService, { errorMessage } from "@/services/piholeApi";
import type { PiholeInstance } from "@/types/instance";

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
  const mockDelete = vi.fn().mockResolvedValue({ data: {} });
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

describe("PiholeApiService.getQueryLog", () => {
  it("maps API rows into QueryEntry objects", async () => {
    const { mockGet } = mockCreate({
      "/api/queries": {
        queries: [
          {
            time: 1700000001,
            type: "A",
            domain: "example.com",
            status: "FORWARDED",
            client: { ip: "192.168.1.10" },
          },
        ],
      },
    });
    const result = await PiholeApiService.getQueryLog(inst, 100);
    expect(mockGet).toHaveBeenCalledWith("/api/queries", {
      params: { max_results: 100 },
    });
    expect(result[0].domain).toBe("example.com");
    expect(result[0].status).toBe("allowed");
    expect(result[0].timestamp).toBe(1700000001 * 1000);
  });

  it("returns empty array when data missing", async () => {
    mockCreate();
    expect(await PiholeApiService.getQueryLog(inst, 50)).toHaveLength(0);
  });
});

describe("PiholeApiService list management", () => {
  it("getList returns domains for blacklist", async () => {
    mockCreate({
      "/api/domains/deny/exact": {
        domains: [{ id: 1, domain: "evil.com", enabled: true, comment: "" }],
      },
    });
    const r = await PiholeApiService.getList(inst, "black");
    expect(r[0].domain).toBe("evil.com");
  });

  it("getList returns empty array when no data", async () => {
    mockCreate();
    expect(await PiholeApiService.getList(inst, "white")).toEqual([]);
  });

  it("addToList posts the domain", async () => {
    const { mockPost } = mockCreate();
    await PiholeApiService.addToList(inst, "black", "tracker.com", "block");
    expect(mockPost).toHaveBeenCalledWith(
      "/api/domains/deny/exact",
      expect.objectContaining({ domain: "tracker.com" }),
    );
  });

  it("addToList throws on an error body", async () => {
    mockCreate({}, { error: { message: "Already exists" } });
    await expect(
      PiholeApiService.addToList(inst, "black", "dupe.com"),
    ).rejects.toThrow("Already exists");
  });

  it("removeFromList deletes the domain", async () => {
    const { mockDelete } = mockCreate();
    await PiholeApiService.removeFromList(inst, "white", "safe.com");
    expect(mockDelete).toHaveBeenCalledWith(
      "/api/domains/allow/exact/safe.com",
    );
  });
});

describe("PiholeApiService adlist management", () => {
  it("getAdlists returns lists", async () => {
    mockCreate({
      "/api/lists": {
        lists: [
          {
            id: 1,
            address: "https://hosts.file/list.txt",
            enabled: true,
            comment: "",
          },
        ],
      },
    });
    expect((await PiholeApiService.getAdlists(inst))[0].address).toBe(
      "https://hosts.file/list.txt",
    );
  });

  it("addAdlist posts to the lists endpoint", async () => {
    const { mockPost } = mockCreate();
    await PiholeApiService.addAdlist(
      inst,
      "https://new.list/domains.txt",
      "New",
    );
    expect(mockPost).toHaveBeenCalledWith(
      "/api/lists",
      expect.objectContaining({ address: "https://new.list/domains.txt" }),
      { params: { type: "block" } },
    );
  });

  it("removeAdlist throws when the list is unknown", async () => {
    mockCreate();
    await expect(
      PiholeApiService.removeAdlist(inst, "https://old.list/domains.txt"),
    ).rejects.toThrow("Adlist not found");
  });

  it("addAdlist throws on failure", async () => {
    mockCreate({}, { error: { message: "URL already exists" } });
    await expect(
      PiholeApiService.addAdlist(inst, "https://dupe.list"),
    ).rejects.toThrow("URL already exists");
  });
});

describe("PiholeApiService.getVersions", () => {
  it("falls back to the tag", async () => {
    mockCreate({
      "/api/info/version": {
        version: { core: { tag: "v6.0.5" }, FTL: { tag: "v6.0.4" } },
      },
    });
    const r = await PiholeApiService.getVersions(inst);
    expect(r.core_current).toBe("v6.0.5");
    expect(r.FTL_current).toBe("v6.0.4");
  });
});

describe("PiholeApiService.getOverTimeData", () => {
  it("returns domains and ads", async () => {
    mockCreate({
      "/api/history": { history: [{ timestamp: 1, total: 5, blocked: 1 }] },
    });
    const r = await PiholeApiService.getOverTimeData(inst);
    expect(r.domains["1"]).toBe(5);
  });
  it("returns empty objects when absent", async () => {
    mockCreate();
    const r = await PiholeApiService.getOverTimeData(inst);
    expect(r.domains).toEqual({});
  });
});

describe("PiholeApiService.getTopDomains", () => {
  it("normalises keys to topDomains/topBlocked", async () => {
    const { mockGet } = mockCreate();
    mockGet.mockImplementation((_url: string, config?: unknown) => {
      const { blocked } = (config as { params: { blocked: boolean } }).params;
      const row = blocked
        ? { domain: "bad.com", count: 100 }
        : { domain: "g.com", count: 500 };
      return Promise.resolve({ data: { domains: [row] } });
    });
    const r = await PiholeApiService.getTopDomains(inst, 10);
    expect(r.topDomains).toEqual({ "g.com": 500 });
    expect(r.topBlocked).toEqual({ "bad.com": 100 });
  });
});

describe("PiholeApiService.getTopClients", () => {
  it("keys clients by name or ip", async () => {
    mockCreate({
      "/api/stats/top_clients": {
        clients: [{ ip: "10.0.0.1", count: 1000 }],
      },
    });
    expect((await PiholeApiService.getTopClients(inst, 5))["10.0.0.1"]).toBe(
      1000,
    );
  });
});

describe("PiholeApiService blocking control", () => {
  it("enableBlocking posts blocking: true", async () => {
    const { mockPost } = mockCreate({}, { blocking: "enabled" });
    await PiholeApiService.enableBlocking(inst);
    expect(mockPost).toHaveBeenCalledWith("/api/dns/blocking", {
      blocking: true,
    });
  });

  it("disableBlocking with 0 sends no timer", async () => {
    const { mockPost } = mockCreate({}, { blocking: "disabled" });
    await PiholeApiService.disableBlocking(inst, 0);
    expect(mockPost).toHaveBeenCalledWith("/api/dns/blocking", {
      blocking: false,
    });
  });

  it("disableBlocking with 300 sends timer: 300", async () => {
    const { mockPost } = mockCreate({}, { blocking: "disabled" });
    await PiholeApiService.disableBlocking(inst, 300);
    expect(mockPost).toHaveBeenCalledWith("/api/dns/blocking", {
      blocking: false,
      timer: 300,
    });
  });
});

describe("PiholeApiService.testConnection", () => {
  it("returns ok:true on valid response", async () => {
    mockCreate(SUMMARY_ROUTES);
    const r = await PiholeApiService.testConnection(inst);
    expect(r.ok).toBe(true);
  });

  it("returns ok:false when response invalid", async () => {
    mockCreate({ "/api/stats/summary": { something: "else" } });
    expect(await PiholeApiService.testConnection(inst)).toMatchObject({
      ok: false,
      message: "Connected but invalid response",
    });
  });

  it("returns ok:false on network error", async () => {
    mockNetworkError("ECONNREFUSED");
    const r = await PiholeApiService.testConnection(inst);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("ECONNREFUSED");
  });
});

describe("errorMessage helper", () => {
  it("extracts nested API error message", () =>
    expect(
      errorMessage({
        response: { data: { error: { message: "Unauthorized" } } },
      }),
    ).toBe("Unauthorized"));
  it("extracts top-level response message", () =>
    expect(errorMessage({ response: { data: { message: "Not found" } } })).toBe(
      "Not found",
    ));
  it("falls back to err.message", () =>
    expect(errorMessage(new Error("Network error"))).toBe("Network error"));
  it("returns Unknown error for null", () =>
    expect(errorMessage(null)).toBe("Unknown error"));
  it("returns Unknown error for empty obj", () =>
    expect(errorMessage({})).toBe("Unknown error"));
});

describe("PiholeApiService.formatUptime", () => {
  it("formats 1d 1h 1m", () =>
    expect(PiholeApiService.formatUptime(90061)).toBe("1d 1h 1m"));
  it("formats 1h 1m", () =>
    expect(PiholeApiService.formatUptime(3661)).toBe("1h 1m"));
  it("formats 5m", () => expect(PiholeApiService.formatUptime(300)).toBe("5m"));
  it("returns <1m", () =>
    expect(PiholeApiService.formatUptime(30)).toBe("<1m"));
  it("returns null for null", () =>
    expect(PiholeApiService.formatUptime(null)).toBeNull());
  it("formats 2d 3h 15m", () =>
    expect(PiholeApiService.formatUptime(2 * 86400 + 3 * 3600 + 15 * 60)).toBe(
      "2d 3h 15m",
    ));
});

describe("PiholeApiService v6 authentication", () => {
  it("v6 authenticates via POST /api/auth and uses X-FTL-SID header", async () => {
    const v6: PiholeInstance = { ...inst };
    // Clear any cached session so auth fires fresh
    PiholeApiService.clearSession(v6.id);

    let capturedHeaders: Record<string, unknown> = {};
    let postBody: unknown = null;

    vi.mocked(axios.create).mockReturnValue({
      post: vi.fn().mockImplementation((_url: string, body: unknown) => {
        postBody = body;
        // Return session ID from POST /api/auth
        return Promise.resolve({
          data: { session: { sid: "test-session-123", valid: true } },
        });
      }),
      get: vi.fn().mockImplementation((url: string) => {
        if (url === "/api/stats/summary")
          return Promise.resolve({
            data: {
              queries: {
                total: 0,
                blocked: 0,
                percent_blocked: 0,
                forwarded: 0,
                cached: 0,
              },
              clients: { active: 0, total: 0 },
              gravity: { domains_being_blocked: 0, last_update: 0 },
            },
          });
        return Promise.resolve({ data: { blocking: "enabled" } });
      }),
      interceptors: {
        request: {
          use: vi.fn(
            (
              fn: (c: {
                headers: Record<string, unknown>;
                params: Record<string, unknown>;
              }) => unknown,
            ) => {
              const c = { headers: {}, params: {} };
              fn(c);
              capturedHeaders = c.headers;
            },
          ),
        },
      },
    } as unknown as AxiosInstance);

    await PiholeApiService.getSummary(v6);
    // The auth POST should have sent the password
    expect(postBody).toEqual({ password: "test-token" });
    // Subsequent requests use X-FTL-SID
    expect(capturedHeaders["X-FTL-SID"]).toBe("test-session-123");
    PiholeApiService.clearSession(v6.id);
  });
});
