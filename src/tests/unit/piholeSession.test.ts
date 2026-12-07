import { describe, it, expect, vi, beforeEach } from "vitest";
import axios, { type AxiosInstance } from "axios";
import { setActivePinia, createPinia } from "pinia";
import api, { ensureV6Session, _v6Client } from "@/services/piholeApi";
import { useInstanceStore } from "@/stores/instanceStore";
import { LEGACY_V5_MESSAGE, type PiholeInstance } from "@/types/instance";

vi.mock("axios");

const good: PiholeInstance = {
  id: "s",
  name: "S",
  url: "http://pi.hole",
  apiToken: "right",
  status: "online",
  addedAt: "",
};
const bad = { ...good, apiToken: "wrong" };

const SUMMARY = {
  queries: { total: 1, blocked: 0, percent_blocked: 0 },
  clients: { active: 1, total: 1 },
  gravity: { domains_being_blocked: 1 },
};

const unauthorized = () =>
  Object.assign(new Error("Unauthorized"), { response: { status: 401 } });

let logins = 0;
const post = vi.fn();
const get = vi.fn();
const del = vi.fn();

const answerGet = (url: string) =>
  Promise.resolve({
    data:
      url === "/api/stats/summary"
        ? SUMMARY
        : url === "/api/dns/blocking"
          ? { blocking: "enabled" }
          : {},
  });

const answerLogin = (_url: string, body: { password: string }) => {
  if (body.password !== "right") return Promise.reject(unauthorized());
  logins++;
  return Promise.resolve({ data: { session: { sid: `sid-${logins}` } } });
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const logoutOf = (sid: string) => [
  "/api/auth",
  { headers: { "X-FTL-SID": sid } },
];

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  logins = 0;
  post.mockReset().mockImplementation(answerLogin);
  get.mockReset().mockImplementation(answerGet);
  del.mockReset().mockResolvedValue({ data: {} });
  vi.mocked(axios.create).mockReturnValue({
    get,
    post,
    delete: del,
    interceptors: { request: { use: vi.fn() } },
  } as unknown as AxiosInstance);
});

describe("base URL", () => {
  it("calls the instance directly, without a trailing slash", async () => {
    await api.getSummary({ ...good, url: "http://pi.hole/" });
    const used = vi.mocked(axios.create).mock.calls.map((c) => c[0]?.baseURL);
    expect(new Set(used)).toEqual(new Set(["http://pi.hole"]));
  });
});

describe("shared login", () => {
  it("logs in once for parallel calls", async () => {
    await Promise.all([
      api.getSummary(good),
      api.getVersions(good),
      api.getSystemInfo(good),
    ]);
    expect(logins).toBe(1);
  });

  it("reports the Pi-hole error for an empty password", async () => {
    await expect(ensureV6Session({ ...good, apiToken: "" })).rejects.toThrow(
      "Unauthorized",
    );
    expect(post).toHaveBeenCalledWith("/api/auth", { password: "" });
  });

  it("logs in again after a failed login", async () => {
    await expect(ensureV6Session(bad)).rejects.toThrow("Unauthorized");
    await expect(ensureV6Session(good)).resolves.toBe("sid-1");
  });

  it("logs in once when parallel calls find an expired session", async () => {
    await ensureV6Session(good);
    const late = deferred<void>();
    get
      .mockImplementationOnce(() => Promise.reject(unauthorized()))
      .mockImplementationOnce(async () => {
        await late.promise;
        throw unauthorized();
      });
    const first = api.getVersions(good);
    const second = api.getVersions(good);
    await first;
    late.resolve();
    await second;
    expect(logins).toBe(2);
  });
});

describe("endSession", () => {
  it("deletes the session on the server and drops the cache", async () => {
    await ensureV6Session(good);
    await api.endSession(good);
    expect(del).toHaveBeenCalledWith(...logoutOf("sid-1"));
    await expect(ensureV6Session(good)).resolves.toBe("sid-2");
  });

  it("ignores a failed logout", async () => {
    await ensureV6Session(good);
    del.mockRejectedValue(new Error("offline"));
    await expect(api.endSession(good)).resolves.toBeUndefined();
  });

  it("sends nothing without a session or for a legacy instance", async () => {
    await api.endSession(good);
    await ensureV6Session(good);
    await api.endSession({ ...good, legacyV5: true });
    expect(del).not.toHaveBeenCalled();
  });

  it("does not cache the sid of a login that was in flight", async () => {
    const answer = deferred<unknown>();
    post.mockImplementationOnce(() => answer.promise);
    const stale = ensureV6Session(good);
    await api.endSession(good);
    const fresh = ensureV6Session(good);
    answer.resolve({ data: { session: { sid: "sid-late" } } });

    await expect(stale).rejects.toThrow("Session ended during login");
    await expect(fresh).resolves.toBe("sid-1");
    await expect(ensureV6Session(good)).resolves.toBe("sid-1");
    expect(del).toHaveBeenCalledWith(...logoutOf("sid-late"));
  });

  it("stops a request in flight from logging in again", async () => {
    await ensureV6Session(good);
    const answer = deferred<void>();
    get.mockImplementationOnce(async () => {
      await answer.promise;
      throw unauthorized();
    });
    const stale = api.getVersions(good);
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    await api.endSession(good);
    answer.resolve();
    await expect(stale).rejects.toThrow("Unauthorized");
    expect(logins).toBe(1);
  });
});

describe("testConnection", () => {
  it("fails a wrong password after a good test", async () => {
    expect((await api.testConnection(good)).ok).toBe(true);
    expect((await api.testConnection(bad)).ok).toBe(false);
  });

  it("neither reads nor writes the session cache", async () => {
    await ensureV6Session(good);
    expect((await api.testConnection(good)).ok).toBe(true);
    expect(logins).toBe(2);
    expect(del.mock.calls).toEqual([logoutOf("sid-2")]);
    await expect(ensureV6Session(good)).resolves.toBe("sid-1");
  });

  it("logs out when the summary request fails", async () => {
    get.mockRejectedValue(new Error("boom"));
    expect(await api.testConnection(good)).toMatchObject({
      ok: false,
      message: "boom",
    });
    expect(del).toHaveBeenCalledWith(...logoutOf("sid-1"));
  });

  it("sends nothing for a legacy instance", async () => {
    const result = await api.testConnection({ ...good, legacyV5: true });
    expect(result.message).toBe(LEGACY_V5_MESSAGE);
    expect(post).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });
});

describe("session binding", () => {
  const moved = { ...good, url: "http://other.hole" };

  const sidSentFor = (instance: PiholeInstance) => {
    const use = vi.fn();
    vi.mocked(axios.create).mockReturnValueOnce({
      interceptors: { request: { use } },
    } as unknown as AxiosInstance);
    _v6Client(instance);
    const config = { headers: {} as Record<string, string> };
    use.mock.calls[0][0](config);
    return config.headers["X-FTL-SID"];
  };

  it("never sends a sid to another url", async () => {
    await ensureV6Session(good);
    expect(sidSentFor(moved)).toBeUndefined();
    await expect(ensureV6Session(moved)).resolves.toBe("sid-2");
    expect(sidSentFor(good)).toBe("sid-1");
    expect(sidSentFor(moved)).toBe("sid-2");
  });

  it.each([{ url: "http://other.hole" }, { apiToken: "wrong" }])(
    "does not share a pending login after a change of %o",
    async (change) => {
      const answer = deferred<unknown>();
      post.mockImplementationOnce(() => answer.promise);
      const first = ensureV6Session(good);
      const second = ensureV6Session({ ...good, ...change });
      answer.resolve({ data: { session: { sid: "sid-first" } } });
      await Promise.allSettled([first, second]);
      expect(post).toHaveBeenCalledTimes(2);
    },
  );

  it("drops every pending login of an ended instance", async () => {
    const answer = deferred<unknown>();
    post.mockImplementationOnce(() => answer.promise);
    const stale = ensureV6Session(moved);
    await api.endSession(good);
    const fresh = ensureV6Session(moved);
    answer.resolve({ data: { session: { sid: "sid-late" } } });
    await expect(stale).rejects.toThrow("Session ended during login");
    await expect(fresh).resolves.toBe("sid-1");
  });

  it("clears the sids of all urls of an instance", async () => {
    await ensureV6Session(good);
    await ensureV6Session(moved);
    api.clearSession(good.id);
    expect(sidSentFor(good)).toBeUndefined();
    expect(sidSentFor(moved)).toBeUndefined();
  });

  it("keeps the sid however old it is", async () => {
    vi.useFakeTimers();
    try {
      await ensureV6Session(good);
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
      await expect(ensureV6Session(good)).resolves.toBe("sid-1");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("instanceStore session cleanup", () => {
  function setup() {
    setActivePinia(createPinia());
    const store = useInstanceStore();
    const { id } = store.addInstance({
      name: "S",
      url: "http://pi.hole",
      apiToken: "right",
    });
    const end = vi.spyOn(api, "endSession").mockResolvedValue();
    end.mockClear();
    return { store, id, end };
  }

  it.each([{ url: "http://other.hole" }, { apiToken: "new" }])(
    "ends the session of the old instance on %o",
    (change) => {
      const { store, id, end } = setup();
      store.updateInstance(id, change);
      expect(end).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          id,
          url: "http://pi.hole",
          apiToken: "right",
        }),
      );
    },
  );

  it("keeps the session on a rename", () => {
    const { store, id, end } = setup();
    store.updateInstance(id, {
      name: "New",
      url: "http://pi.hole",
      apiToken: "right",
    });
    expect(end).not.toHaveBeenCalled();
  });

  it("ends the session on remove", () => {
    const { store, id, end } = setup();
    store.removeInstance(id);
    expect(end).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id, url: "http://pi.hole" }),
    );
  });
});

// Walks non-enumerable properties too, which JSON.stringify skips.
const dumpAll = (value: unknown): string =>
  value && typeof value === "object"
    ? Object.getOwnPropertyNames(value)
        .map((k) => `${k}:${dumpAll((value as Record<string, unknown>)[k])}`)
        .join()
    : String(value);

describe("login errors", () => {
  const secret = { ...good, apiToken: "hunter2-secret" };

  it.each([
    [401, { response: { status: 401, data: {} } }],
    [undefined, {}],
  ])("keeps the password out of a failed login (status %s)", async (status, extra) => {
    const config = { data: JSON.stringify({ password: secret.apiToken }) };
    post.mockRejectedValue(
      Object.assign(new Error("Request failed"), { config }, extra),
    );

    const err = await api.getVersions(secret).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("Request failed");
    expect((err as { response?: { status: number } }).response?.status).toBe(
      status,
    );
    const dump = JSON.stringify(err) + dumpAll(err);
    expect(dump).not.toContain(secret.apiToken);
  });
});

describe("errors that leave the service", () => {
  const axiosError = (status?: number) =>
    Object.assign(new Error("Request failed"), {
      config: {
        headers: { "X-FTL-SID": "sid-1" },
        data: '{"password":"right"}',
      },
      request: { header: "X-FTL-SID: sid-1" },
      ...(status !== undefined && {
        response: {
          status,
          data: { error: { message: "Pi-hole says no" } },
          config: { headers: { "X-FTL-SID": "sid-1" } },
        },
      }),
    });

  // JSON.stringify alone skips the non-enumerable message.
  const everything = (err: unknown) =>
    JSON.stringify(err, (_key, value: unknown) =>
      value instanceof Error
        ? Object.fromEntries(
            Object.getOwnPropertyNames(value).filter((k) => k !== "stack").map((k) => [
              k,
              (value as unknown as Record<string, unknown>)[k],
            ]),
          )
        : value,
    );

  it("carry the status and Pi-hole message, but no sid or password", async () => {
    get.mockRejectedValue(axiosError(500));
    const err = await api.getStatus(good).catch((e: unknown) => e);
    expect(err).toMatchObject({
      message: "Pi-hole says no",
      response: { status: 500 },
    });
    expect(everything(err)).not.toMatch(/sid-1|right/);
  });

  it("are clean without a response", async () => {
    get.mockRejectedValue(axiosError());
    const err = await api.getStatus(good).catch((e: unknown) => e);
    expect((err as Error).message).toBe("Request failed");
    expect(everything(err)).not.toMatch(/sid-1|right/);
  });

  it("are clean when the login fails", async () => {
    post.mockRejectedValue(axiosError(401));
    const err = await ensureV6Session(good).catch((e: unknown) => e);
    expect(err).toMatchObject({ response: { status: 401 } });
    expect(everything(err)).not.toMatch(/sid-1|right/);
  });
});
