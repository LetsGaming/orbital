import { describe, it, expect, vi, beforeEach } from "vitest";
import axios, { type AxiosInstance } from "axios";
import api from "@/services/piholeApi";
import type { PiholeInstance } from "@/types/instance";

vi.mock("axios");

const i: PiholeInstance = {
  id: "v",
  name: "V",
  url: "http://pi.hole",
  apiToken: "pw",
  status: "online",
  addedAt: "",
};

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();

const answer = (routes: Record<string, unknown>) =>
  get.mockImplementation((url: string) =>
    Promise.resolve({ data: routes[url] ?? {} }),
  );

const SYSTEM = { system: { uptime: 60 } };

const temperature = async (sensors: unknown) => {
  answer({ "/api/info/system": SYSTEM, "/api/info/sensors": { sensors } });
  return (await api.getSystemInfo(i)).cpu_temp;
};

beforeEach(() => {
  sessionStorage.clear();
  get.mockReset();
  post.mockReset().mockResolvedValue({ data: { session: { sid: "s" } } });
  del.mockReset().mockResolvedValue({ data: {}, status: 204 });
  vi.mocked(axios.create).mockReturnValue({
    get,
    post,
    delete: del,
    interceptors: { request: { use: vi.fn() } },
  } as unknown as AxiosInstance);
});

describe("v6 endpoints", () => {
  it("deletes an adlist by address and type", async () => {
    await api.removeAdlist(i, "https://x/list.txt");
    expect(del).toHaveBeenCalledWith(
      "/api/lists/https%3A%2F%2Fx%2Flist.txt",
      { params: { type: "block" } },
    );
    expect(get).not.toHaveBeenCalled();
  });

  it("asks for the query count with length", async () => {
    answer({ "/api/queries": { queries: [] } });
    await api.getQueryLog(i, 500);
    expect(get).toHaveBeenCalledWith("/api/queries", {
      params: { length: 500 },
    });
  });
});

describe("response shape", () => {
  it.each([
    ["domain list", () => api.getList(i, "black")],
    ["adlists", () => api.getAdlists(i)],
    ["query log", () => api.getQueryLog(i)],
  ])("rejects a non-API answer for the %s", async (what, call) => {
    get.mockResolvedValue({ data: "<html>" });
    await expect(call()).rejects.toThrow(
      `Unexpected response from Pi-hole (${what})`,
    );
  });
});

describe("CPU temperature", () => {
  it.each([
    [{ cpu_temp: 48.31, unit: "C" }, "48.3"],
    [{ cpu_temp: 122, unit: "F" }, "50"],
    [{ cpu_temp: 323.15, unit: "K" }, "50"],
    [{ cpu_temp: null, unit: "C" }, undefined],
    [undefined, undefined],
  ])("reads %o as %s", async (sensors, expected) => {
    expect(await temperature(sensors)).toBe(expected);
  });

  it("keeps the system info when the sensors request fails", async () => {
    get.mockImplementation((url: string) =>
      url === "/api/info/sensors"
        ? Promise.reject(new Error("no sensors"))
        : Promise.resolve({ data: SYSTEM }),
    );
    expect(await api.getSystemInfo(i)).toEqual({ uptime: "60" });
  });
});

describe("errors", () => {
  it("carry the Pi-hole message and the status", async () => {
    del.mockRejectedValue(
      Object.assign(new Error("Request failed with status code 404"), {
        response: {
          status: 404,
          data: { error: { message: "Item not found" } },
        },
      }),
    );
    await expect(api.removeFromList(i, "black", "a.com")).rejects.toMatchObject(
      { message: "Item not found", response: { status: 404 } },
    );
  });
});
