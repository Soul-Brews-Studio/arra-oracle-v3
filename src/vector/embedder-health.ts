/**
 * Reachability of the registered embedding services, for GET /api/vector/health (#3123).
 *
 * The health answer never waits on a service. `read()` is synchronous: it returns what the last probe found and,
 * when that is older than the TTL (or there is none), starts one probe in the background for the next caller.
 * One probe per service at a time. A service that has never been probed reads `unknown`; a disabled one is never
 * probed. The probe is GET <service>/health only (cheap, no embedding is paid for); /api/vector/embedders/:name/test
 * is the deeper check.
 */
import { listEmbedders, embedUrl, type RegisteredEmbedder } from './embedder-registry.ts';
import { RemoteHttpEmbeddings } from './embedding-backends.ts';

export type EmbedderReachability = 'up' | 'down' | 'unknown';
export interface EmbedderHealthRow {
  name: string;
  plugin?: string;
  enabled: boolean;
  status: EmbedderReachability;
  /** ISO time of the probe that produced `status`; absent while `unknown` and never probed. */
  checkedAt?: string;
}
export interface EmbedderHealthOptions {
  list?: () => RegisteredEmbedder[];
  /** True when the service answered its health route. Must settle on its own; the default has a timeout. */
  probe?: (entry: RegisteredEmbedder) => Promise<boolean>;
  ttlMs?: number;
  now?: () => number;
}

export const EMBEDDER_HEALTH_TTL_MS = 30_000;
const PROBE_TIMEOUT_MS = 2_000;

const defaultProbe = (entry: RegisteredEmbedder): Promise<boolean> =>
  new RemoteHttpEmbeddings({ url: embedUrl(entry.endpoint), model: entry.model, timeoutMs: PROBE_TIMEOUT_MS, retryDelayMs: 0 }).health();

interface Cached { endpoint: string; up: boolean; at: number }

export function createEmbedderHealth(options: EmbedderHealthOptions = {}) {
  const list = options.list ?? listEmbedders;
  const probe = options.probe ?? defaultProbe;
  const ttlMs = options.ttlMs ?? EMBEDDER_HEALTH_TTL_MS;
  const now = options.now ?? Date.now;
  const cache = new Map<string, Cached>();
  const probing = new Set<string>();

  function refresh(entry: RegisteredEmbedder) {
    if (probing.has(entry.name)) return;
    probing.add(entry.name);
    let attempt: Promise<boolean>;
    try { attempt = probe(entry); } catch { attempt = Promise.resolve(false); }
    attempt
      .catch(() => false)
      .then((up) => { cache.set(entry.name, { endpoint: entry.endpoint, up, at: now() }); })
      .finally(() => { probing.delete(entry.name); });
  }

  function read(): EmbedderHealthRow[] {
    let entries: RegisteredEmbedder[];
    try { entries = list(); } catch { entries = []; }
    const names = new Set(entries.map((entry) => entry.name));
    for (const name of cache.keys()) if (!names.has(name)) cache.delete(name);
    return entries.map((entry) => {
      const base = { name: entry.name, ...(entry.plugin && { plugin: entry.plugin }), enabled: entry.enabled };
      if (!entry.enabled) return { ...base, status: 'unknown' as const };
      let hit = cache.get(entry.name);
      if (hit && hit.endpoint !== entry.endpoint) { cache.delete(entry.name); hit = undefined; }
      if (!hit || now() - hit.at >= ttlMs) refresh(entry);
      return hit
        ? { ...base, status: hit.up ? 'up' as const : 'down' as const, checkedAt: new Date(hit.at).toISOString() }
        : { ...base, status: 'unknown' as const };
    });
  }

  return { read, clear: () => cache.clear() };
}

/** The one the server uses. */
export const embedderHealth = createEmbedderHealth();
