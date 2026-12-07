import { describe, it, expect, vi, beforeEach } from "vitest";
import axios, { type AxiosInstance } from "axios";
import { setActivePinia, createPinia } from "pinia";
import api, { ensureV6Session } from "@/services/piholeApi";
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

describe("shared login", () => {
  it("logs in once for parallel calls", async () => {
    await Promise.all([
      api.getSummary(good),
      api.getVersions(good),
      api.getSystemInfo(good),
    ]);
    expect(logins).toBe(1);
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
