import axios, { type AxiosInstance } from "axios";
import { LEGACY_V5_MESSAGE, type PiholeInstance } from "@/types/instance";
import type {
  PiholeSummary,
  BlockingStatus,
  QueryEntry,
  QueryStatus,
  Adlist,
  DomainEntry,
  DomainListType,
  TopDomainsResult,
  TopDomainsMap,
  TopClientsMap,
  OverTimeData,
  PiholeVersions,
  ConnectionTestResult,
} from "@/types/api";
import type { SyncItem } from "@/services/syncService";

type ListUpdate = Pick<SyncItem, "comment" | "enabled" | "groups">;

// ─── v6 Session cache ─────────────────────────────────────────────────────────

const SESSION_KEY_PFX = "orbital_v6sid_";

// Keys are JSON arrays that start with the instance id, so that a sid or a
// login is bound to its url and can still be found by id alone.
function boundKey(...parts: string[]): string {
  return JSON.stringify(parts);
}

function keyPrefix(instanceId: string): string {
  return boundKey(instanceId).slice(0, -1) + ",";
}

function sessionKey(instance: PiholeInstance): string {
  return SESSION_KEY_PFX + boundKey(instance.id, instance.url);
}

// FTL's session timeout slides with each request, so the sid is kept until the
// server rejects it.
function loadSession(instance: PiholeInstance): string | null {
  try {
    return sessionStorage.getItem(sessionKey(instance));
  } catch {
    return null;
  }
}

function saveSession(instance: PiholeInstance, sid: string): void {
  try {
    sessionStorage.setItem(sessionKey(instance), sid);
  } catch {
    // ignore
  }
}

function dropSession(instance: PiholeInstance): void {
  try {
    sessionStorage.removeItem(sessionKey(instance));
  } catch {
    // ignore
  }
}

// ─── Dev proxy helpers ────────────────────────────────────────────────────────

function baseURL(instanceUrl: string): string {
  if (import.meta.env.DEV) {
    const b64 = btoa(instanceUrl.replace(/\/$/, ""))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    return `/pihole-proxy/${b64}`;
  }
  return instanceUrl.replace(/\/$/, "");
}

// ─── HTTP client factories ────────────────────────────────────────────────────

function v6Client(instance: PiholeInstance): AxiosInstance {
  const client = axios.create({
    baseURL: baseURL(instance.url),
    timeout: 10_000,
  });
  client.interceptors.request.use((cfg) => {
    const sid = loadSession(instance);
    if (sid) cfg.headers["X-FTL-SID"] = sid;
    return cfg;
  });
  return client;
}

async function login(instance: PiholeInstance): Promise<string> {
  if (instance.legacyV5) throw new Error(LEGACY_V5_MESSAGE);
  const client = axios.create({
    baseURL: baseURL(instance.url),
    timeout: 10_000,
  });
  const { data } = await client
    .post<{ session?: { sid?: string } }>("/api/auth", {
      password: instance.apiToken,
    })
    .catch((err: unknown) => {
      // The AxiosError holds the request body, and with it the password.
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      throw Object.assign(
        new Error(errorMessage(err)),
        status !== undefined && { response: { status } },
      );
    });

  const sid = data?.session?.sid;
  if (!sid) throw new Error("v6 auth failed — check your Pi-hole web password");
  return sid;
}

// FTL has only 16 API seats, so a session that is no longer used is deleted.
async function logout(instance: PiholeInstance, sid: string): Promise<void> {
  try {
    const client = axios.create({
      baseURL: baseURL(instance.url),
      timeout: 10_000,
    });
    await client.delete("/api/auth", { headers: { "X-FTL-SID": sid } });
  } catch {
    // The server expires the session on its own.
  }
}

const pendingLogins = new Map<string, Promise<string>>();
// Counts endSession calls per instance, to detect work that started before one.
const sessionEpochs = new Map<string, number>();

function sessionEpoch(instanceId: string): number {
  return sessionEpochs.get(instanceId) ?? 0;
}

async function ensureV6Session(instance: PiholeInstance): Promise<string> {
  if (instance.legacyV5) throw new Error(LEGACY_V5_MESSAGE);
  const existing = loadSession(instance);
  if (existing) return existing;

  const key = boundKey(instance.id, instance.url, instance.apiToken);
  const pending = pendingLogins.get(key);
  if (pending) return pending;

  const epoch = sessionEpoch(instance.id);
  const attempt: Promise<string> = (async () => {
    const sid = await login(instance);
    if (epoch !== sessionEpoch(instance.id)) {
      await logout(instance, sid);
      throw new Error("Session ended during login");
    }
    saveSession(instance, sid);
    return sid;
  })().finally(() => {
    if (pendingLogins.get(key) === attempt) pendingLogins.delete(key);
  });
  pendingLogins.set(key, attempt);
  return attempt;
}

function clearV6Session(instanceId: string): void {
  const prefix = SESSION_KEY_PFX + keyPrefix(instanceId);
  try {
    // Backwards, because a removal shifts the later keys down.
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

// ─── Error normalisation ──────────────────────────────────────────────────────

export function errorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as Record<string, unknown>;
    const nested = (e?.response as Record<string, unknown>)?.data;
    if (nested && typeof nested === "object") {
      const d = nested as Record<string, unknown>;
      if (typeof d?.error === "object" && d.error) {
        const msg = (d.error as Record<string, unknown>)?.message;
        if (typeof msg === "string") return msg;
      }
      if (typeof d?.message === "string") return d.message;
    }
    if (typeof e?.message === "string") return e.message;
  }
  return "Unknown error";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function expectArray<T>(value: unknown, what: string): T[] {
  if (!Array.isArray(value))
    throw new Error(`Unexpected response from Pi-hole (${what})`);
  return value as T[];
}

function expectItems<T>(value: unknown, what: string, nameKey: string): T[] {
  const items = expectArray<Record<string, unknown> | null>(value, what);
  const valid = items.every(
    (item) =>
      typeof item?.[nameKey] === "string" &&
      item[nameKey] !== "" &&
      typeof item.enabled === "boolean" &&
      (item.groups === undefined ||
        (Array.isArray(item.groups) &&
          item.groups.every((g) => typeof g === "number"))),
  );
  if (!valid) throw new Error(`Unexpected response from Pi-hole (${what})`);
  return items as T[];
}

// A write can answer 2xx and still have failed for an item.
function expectWritten(data: unknown, fallback: string): void {
  if (!data || typeof data !== "object") throw new Error(fallback);
  const { error, processed } = data as {
    error?: { message?: string };
    processed?: { errors?: Array<{ error?: string }> };
  };
  if (error) throw new Error(error.message ?? fallback);
  if (processed?.errors?.length)
    throw new Error(processed.errors[0]?.error ?? fallback);
}

// A proxy can answer any request with a 200 page, so only the status that FTL
// sends counts as done.
function expectStatus(res: { status: number }, status: number): void {
  if (res.status !== status)
    throw new Error(`Unexpected response from Pi-hole (HTTP ${res.status})`);
}

function dnsHostPath(line: string): string {
  return `/api/config/dns/hosts/${encodeURIComponent(line)}`;
}

function toCelsius(value: number, unit?: string): number {
  let celsius = value;
  if (unit === "F") celsius = ((value - 32) * 5) / 9;
  if (unit === "K") celsius = value - 273.15;
  return Math.round(celsius * 10) / 10;
}

async function v6Call<T>(
  instance: PiholeInstance,
  fn: (client: AxiosInstance) => Promise<T>,
): Promise<T> {
  try {
    return await withSession(instance, fn);
  } catch (err) {
    if (err instanceof Error) err.message = errorMessage(err);
    throw err;
  }
}

async function withSession<T>(
  instance: PiholeInstance,
  fn: (client: AxiosInstance) => Promise<T>,
): Promise<T> {
  const epoch = sessionEpoch(instance.id);
  const sid = await ensureV6Session(instance);
  try {
    return await fn(v6Client(instance));
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response
      ?.status;
    if (status === 401 && epoch === sessionEpoch(instance.id)) {
      // A parallel call may already have replaced the rejected session.
      if (loadSession(instance) === sid) dropSession(instance);
      await ensureV6Session(instance);
      return fn(v6Client(instance));
    }
    throw err;
  }
}

function v6QueryStatus(status: string | number): QueryStatus {
  if (typeof status === "string") {
    const s = status.toUpperCase();
    if (
      s.includes("GRAVITY") ||
      s.includes("REGEX") ||
      s.includes("DENYLIST") ||
      s.includes("BLOCKED") ||
      s === "SPECIAL_DOMAIN"
    )
      return "blocked";
    if (
      s === "CACHE" ||
      s === "CACHE_STALE" ||
      s === "RETRIED" ||
      s === "RETRIED_DNSSEC"
    )
      return "cached";
    if (s === "IN_PROGRESS" || s === "DBBUSY" || s === "UNKNOWN")
      return "unknown";
    return "allowed";
  }
  if ([1, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15].includes(status as number))
    return "blocked";
  if ([3, 16].includes(status as number)) return "cached";
  if (status === 0) return "unknown";
  return "allowed";
}

async function fetchSummary(client: AxiosInstance): Promise<PiholeSummary> {
  // Both requests share the same authenticated session.
  // Do NOT catch the blocking request silently: a swallowed auth error
  // would always default to "enabled" and mask the real problem.
  const [summaryRes, blockingRes] = await Promise.all([
    client.get<{
      queries: {
        total: number;
        blocked: number;
        percent_blocked: number;
        forwarded?: number;
        cached?: number;
      };
      clients: { active: number; total: number };
      gravity: { domains_being_blocked: number; last_update?: number };
    }>("/api/stats/summary"),
    client.get<{ blocking: "enabled" | "disabled" }>("/api/dns/blocking"),
  ]);
  const d = summaryRes.data;
  if (!d?.queries || !d.clients || !d.gravity)
    throw new Error("Connected but invalid response");
  return {
    status:
      blockingRes.data.blocking === "enabled" ? "enabled" : "disabled",
    dns_queries_today: d.queries.total,
    ads_blocked_today: d.queries.blocked,
    ads_percentage_today: d.queries.percent_blocked,
    domains_being_blocked: d.gravity.domains_being_blocked,
    unique_clients: d.clients.active,
    queries_cached: d.queries.cached,
    queries_forwarded: d.queries.forwarded,
    ...(d.gravity.last_update != null && {
      gravity_last_updated: {
        absolute: d.gravity.last_update,
        relative: { days: 0, hours: 0, minutes: 0 },
      },
    }),
  } as PiholeSummary;
}

// ─── Service ──────────────────────────────────────────────────────────────────

const PiholeApiService = {
  async getSummary(instance: PiholeInstance): Promise<PiholeSummary> {
    return v6Call(instance, fetchSummary);
  },

  async getStatus(
    instance: PiholeInstance,
  ): Promise<{ status: BlockingStatus }> {
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{ blocking: "enabled" | "disabled" }>(
        "/api/dns/blocking",
      );
      return { status: data.blocking === "enabled" ? "enabled" : "disabled" };
    });
  },

  async enableBlocking(
    instance: PiholeInstance,
  ): Promise<{ status: BlockingStatus }> {
    return v6Call(instance, async (client) => {
      // POST returns { blocking: "enabled"|"disabled", timer: null }
      const { data } = await client.post<{
        blocking: "enabled" | "disabled";
      }>("/api/dns/blocking", { blocking: true });
      return { status: data.blocking === "enabled" ? "enabled" : "disabled" };
    });
  },

  async disableBlocking(
    instance: PiholeInstance,
    seconds = 0,
  ): Promise<{ status: BlockingStatus }> {
    return v6Call(instance, async (client) => {
      const body: Record<string, unknown> = { blocking: false };
      if (seconds > 0) body.timer = seconds;
      // POST returns { blocking: "enabled"|"disabled", timer: null }
      const { data } = await client.post<{
        blocking: "enabled" | "disabled";
      }>("/api/dns/blocking", body);
      return { status: data.blocking === "enabled" ? "enabled" : "disabled" };
    });
  },

  async getQueryLog(
    instance: PiholeInstance,
    count = 100,
  ): Promise<QueryEntry[]> {
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{ queries?: unknown }>(
        "/api/queries",
        { params: { length: count } },
      );
      return expectArray<{
        time: number;
        type: string;
        domain: string;
        status: string;
        client: { ip: string };
      }>(data?.queries, "query log").map((q) => ({
        timestamp: Math.round(q.time * 1000),
        type: q.type,
        domain: q.domain,
        client: q.client?.ip ?? "",
        statusCode: 0,
        status: v6QueryStatus(q.status),
        rawStatus: q.status,
      }));
    });
  },

  async getTopDomains(
    instance: PiholeInstance,
    count = 10,
  ): Promise<TopDomainsResult> {
    return v6Call(instance, async (client) => {
      // Fetch allowed domains and blocked domains separately or via combined params if supported
      const [allowedRes, blockedRes] = await Promise.all([
        client.get<{ domains?: any }>("/api/stats/top_domains", {
          params: { count, blocked: false },
        }),
        client.get<{ domains?: any }>("/api/stats/top_domains", {
          params: { count, blocked: true },
        }),
      ]);

      const toMap = (arr: any): TopDomainsMap => {
        const map: TopDomainsMap = {};
        if (!arr) return map;

        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (item?.domain) {
              map[item.domain] = item.count;
            }
          }
          return map;
        }

        if (typeof arr === "object") {
          return arr as TopDomainsMap;
        }

        return map;
      };

      return {
        topDomains: toMap(allowedRes.data.domains),
        topBlocked: toMap(blockedRes.data.domains),
      };
    });
  },

  async getTopClients(
    instance: PiholeInstance,
    count = 10,
  ): Promise<TopClientsMap> {
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{
        clients?: Array<{ ip: string; name?: string; count: number }>;
      }>("/api/stats/top_clients", { params: { count } });
      return Object.fromEntries(
        (data.clients ?? []).map((c) => [c.name || c.ip, c.count]),
      );
    });
  },

  async getOverTimeData(instance: PiholeInstance): Promise<OverTimeData> {
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{
        history?: Array<{
          timestamp: number;
          total: number;
          blocked: number;
        }>;
      }>("/api/history");
      const domains: Record<string, number> = {};
      const ads: Record<string, number> = {};
      for (const bucket of data.history ?? []) {
        domains[String(bucket.timestamp)] = bucket.total;
        ads[String(bucket.timestamp)] = bucket.blocked;
      }
      return { domains, ads };
    });
  },

  async getAdlists(instance: PiholeInstance): Promise<Adlist[]> {
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{ lists?: unknown }>("/api/lists", {
        params: { type: "block" },
      });
      return expectItems<{
        id: number;
        address: string;
        enabled: boolean;
        comment: string;
        groups?: number[];
        type?: string;
        number?: number;
      }>(data?.lists, "adlists", "address")
        .filter((l) => !l.type || l.type === "block")
        .map((l) => ({
          id: l.id,
          address: l.address,
          enabled: l.enabled ? 1 : 0,
          comment: l.comment ?? "",
          groups: l.groups,
          number: l.number,
        }));
    });
  },

  async addAdlist(
    instance: PiholeInstance,
    url: string,
    comment = "",
    enabled = true,
  ): Promise<void> {
    return v6Call(instance, async (client) => {
      const { data } = await client.post(
        "/api/lists",
        { address: url, comment, enabled },
        { params: { type: "block" } },
      );
      expectWritten(data, "Failed to add adlist");
    });
  },

  async updateAdlist(
    instance: PiholeInstance,
    url: string,
    { comment, enabled, groups }: ListUpdate,
  ): Promise<void> {
    return v6Call(instance, async (client) => {
      const { data } = await client.put(
        `/api/lists/${encodeURIComponent(url)}`,
        { comment, enabled, groups },
        { params: { type: "block" } },
      );
      expectWritten(data, "Failed to update adlist");
    });
  },

  async removeAdlist(instance: PiholeInstance, url: string): Promise<void> {
    return v6Call(instance, async (client) => {
      const res = await client.delete(
        `/api/lists/${encodeURIComponent(url)}`,
        { params: { type: "block" } },
      );
      expectStatus(res, 204);
    });
  },

  _v6ListType(listType: DomainListType): { type: string; kind: string } {
    switch (listType) {
      case "black":
        return { type: "deny", kind: "exact" };
      case "white":
        return { type: "allow", kind: "exact" };
      case "regex_black":
        return { type: "deny", kind: "regex" };
      case "regex_white":
        return { type: "allow", kind: "regex" };
    }
  },

  async getList(
    instance: PiholeInstance,
    listType: DomainListType,
  ): Promise<DomainEntry[]> {
    const { type, kind } = PiholeApiService._v6ListType(listType);
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{ domains?: unknown }>(
        `/api/domains/${type}/${kind}`,
      );
      // Pi-hole v6 ignores ?type and ?kind query params, so use path segments
      // instead. Filter client-side as a safety net in case the endpoint
      // returns mixed results (e.g. regex entries alongside exact ones).
      return expectItems<{
        id: number;
        domain: string;
        enabled: boolean;
        comment: string;
        groups?: number[];
        type?: string;
        kind?: string;
      }>(data?.domains, "domain list", "domain")
        .filter(
          (d) => (!d.type || d.type === type) && (!d.kind || d.kind === kind),
        )
        .map((d) => ({
          id: d.id,
          domain: d.domain,
          enabled: d.enabled ? 1 : 0,
          comment: d.comment ?? "",
          groups: d.groups,
        }));
    });
  },

  async addToList(
    instance: PiholeInstance,
    listType: DomainListType,
    domain: string,
    comment = "",
    enabled = true,
  ): Promise<void> {
    const { type, kind } = PiholeApiService._v6ListType(listType);
    return v6Call(instance, async (client) => {
      const { data } = await client.post(`/api/domains/${type}/${kind}`, {
        domain,
        comment,
        enabled,
      });
      expectWritten(data, "Failed to add domain");
    });
  },

  async updateListEntry(
    instance: PiholeInstance,
    listType: DomainListType,
    domain: string,
    { comment, enabled, groups }: ListUpdate,
  ): Promise<void> {
    const { type, kind } = PiholeApiService._v6ListType(listType);
    return v6Call(instance, async (client) => {
      const { data } = await client.put(
        `/api/domains/${type}/${kind}/${encodeURIComponent(domain)}`,
        { comment, enabled, groups },
      );
      expectWritten(data, "Failed to update domain");
    });
  },

  async removeFromList(
    instance: PiholeInstance,
    listType: DomainListType,
    domain: string,
  ): Promise<void> {
    const { type, kind } = PiholeApiService._v6ListType(listType);
    return v6Call(instance, async (client) => {
      const res = await client.delete(
        `/api/domains/${type}/${kind}/${encodeURIComponent(domain)}`,
      );
      expectStatus(res, 204);
    });
  },

  async getLocalDns(instance: PiholeInstance): Promise<string[]> {
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{
        config?: { dns?: { hosts?: unknown } };
      }>("/api/config/dns/hosts");
      const lines = expectArray<unknown>(
        data?.config?.dns?.hosts,
        "local DNS records",
      );
      if (!lines.every((l) => typeof l === "string" && /\S\s+\S/.test(l)))
        throw new Error("Unexpected response from Pi-hole (local DNS records)");
      return lines as string[];
    });
  },

  async addLocalDns(instance: PiholeInstance, line: string): Promise<void> {
    return v6Call(instance, async (client) => {
      expectStatus(await client.put(dnsHostPath(line)), 201);
    });
  },

  async removeLocalDns(instance: PiholeInstance, line: string): Promise<void> {
    return v6Call(instance, async (client) => {
      expectStatus(await client.delete(dnsHostPath(line)), 204);
    });
  },

  async updateGravity(instance: PiholeInstance): Promise<void> {
    return v6Call(instance, async (client) => {
      // Pi-hole v6 streams gravity progress as text/event-stream (SSE).
      // Using responseType:'text' + decompress:false prevents Axios from
      // stalling while waiting for a JSON body that never arrives, and
      // avoids decompression errors on the chunked SSE stream.
      await client.post("/api/action/gravity", null, {
        responseType: "text",
        decompress: false,
        // Give gravity enough time to finish on slow hardware (Pi Zero etc.)
        timeout: 120_000,
      });
    });
  },

  async getVersions(instance: PiholeInstance): Promise<PiholeVersions> {
    return v6Call(instance, async (client) => {
      const { data } = await client.get<{
        version?: {
          core?: { local?: { version?: string }; tag?: string };
          FTL?: { local?: { version?: string }; tag?: string };
          web?: { local?: { version?: string }; tag?: string };
        };
      }>("/api/info/version");
      return {
        core_current:
          data.version?.core?.local?.version ?? data.version?.core?.tag,
        FTL_current:
          data.version?.FTL?.local?.version ?? data.version?.FTL?.tag,
        web_current:
          data.version?.web?.local?.version ?? data.version?.web?.tag,
      };
    });
  },

  async getSystemInfo(
    instance: PiholeInstance,
  ): Promise<Record<string, string>> {
    try {
      return await v6Call(instance, async (client) => {
        const [{ data }, sensors] = await Promise.all([
          client.get<{
            system?: {
              uptime?: number;
              cpu?: {
                nprocs?: number;
                "%cpu"?: number;
                load?: { percent?: number[] };
              };
              memory?: {
                ram?: { total?: number; used?: number; "%used"?: number };
              };
              hostname?: string;
            };
          }>("/api/info/system"),
          client
            .get<{
              sensors?: { cpu_temp?: number | null; unit?: string };
            }>("/api/info/sensors")
            .then((res) => res.data?.sensors)
            .catch(() => undefined),
        ]);
        const sys = data.system;
        if (!sys) return {};
        const cpuPercent = sys.cpu?.["%cpu"] ?? sys.cpu?.load?.percent?.[0];
        const memPercent = sys.memory?.ram?.["%used"];

        return {
          ...(cpuPercent != null && { cpu_percent: String(cpuPercent) }),
          ...(sensors?.cpu_temp != null && {
            cpu_temp: String(toCelsius(sensors.cpu_temp, sensors.unit)),
          }),
          ...(sys.cpu?.nprocs != null && {
            cpu_cores: String(sys.cpu.nprocs),
          }),
          ...(sys.memory?.ram?.total != null && {
            mem_total: String(sys.memory.ram.total * 1024),
          }),
          ...(sys.memory?.ram?.used != null && {
            mem_used: String(sys.memory.ram.used * 1024),
          }),
          ...(memPercent != null && {
            mem_percent: String(memPercent.toFixed(1)),
          }),
          ...(sys.uptime != null && { uptime: String(sys.uptime) }),
          ...(sys.hostname != null && { hostname: String(sys.hostname) }),
        };
      });
    } catch {
      return {};
    }
  },

  async testConnection(
    instance: PiholeInstance,
  ): Promise<ConnectionTestResult> {
    const start = Date.now();
    let sid: string | undefined;
    try {
      sid = await login(instance);
      await fetchSummary(
        axios.create({
          baseURL: baseURL(instance.url),
          timeout: 10_000,
          headers: { "X-FTL-SID": sid },
        }),
      );
      const latencyMs = Date.now() - start;
      return { ok: true, message: "Connection successful", latencyMs };
    } catch (err) {
      const latencyMs = Date.now() - start;
      return { ok: false, message: errorMessage(err), latencyMs };
    } finally {
      if (sid) await logout(instance, sid);
    }
  },

  async endSession(instance: PiholeInstance): Promise<void> {
    const sid = loadSession(instance);
    sessionEpochs.set(instance.id, sessionEpoch(instance.id) + 1);
    for (const key of pendingLogins.keys()) {
      if (key.startsWith(keyPrefix(instance.id))) pendingLogins.delete(key);
    }
    dropSession(instance);
    if (sid && !instance.legacyV5) await logout(instance, sid);
  },

  formatUptime(seconds: number | null): string | null {
    if (seconds == null || isNaN(seconds)) return null;
    const d = Math.floor(seconds / 86_400);
    const h = Math.floor((seconds % 86_400) / 3_600);
    const m = Math.floor((seconds % 3_600) / 60);
    const parts: string[] = [];
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}h`);
    if (m) parts.push(`${m}m`);
    return parts.length ? parts.join(" ") : "<1m";
  },

  clearSession(instanceId: string): void {
    clearV6Session(instanceId);
  },
  errorMessage,
};

export default PiholeApiService;
export { v6Client as _v6Client, ensureV6Session };
