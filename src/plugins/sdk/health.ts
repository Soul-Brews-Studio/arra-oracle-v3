/**
 * `host.health.contribute(fn)` (#3159, SDK 0.2.5): a plugin adds a small status of its own to `GET /api/health` under
 * `plugins.<name>`. It is how a moved feature keeps the health section it had in core (memory-tiers' consolidation worker).
 *
 * `fn()` returns a JSON object (`{ status: 'ok' | 'degraded' | ..., ...details }`; a missing `status` is `ok`), at most
 * 4 KiB. It must be fast and side-effect free. Health never waits on it for long and never fails because of it:
 *   - an entry is read from a cache (TTL 5 s); a stale one is returned as it is and refreshed once in the background, as the
 *     vector health probe does, so the usual health request waits for no plugin at all;
 *   - the first read of a plugin (nothing cached) waits at most `HEALTH_BOX_MS` (250 ms), all plugins in parallel;
 *   - a throw, a rejection, a timeout, a non-object or an oversize answer is `{ status: 'unknown', error }`;
 *   - a function that has not settled is not called again, so a hung one costs one call, not one per request;
 *   - it runs with no request's space: one answer is kept for every caller, so it must not be about the space of the one who asked;
 *   - a contribution never changes core's own `status`: it is information, not a verdict.
 * One contribution per plugin (a second `contribute` replaces the first). Core drops it when the plugin's runtime stops
 * (reload, uninstall, shutdown), like its event listeners, and its `init` registers again.
 */
import { inNoSpace } from '@/middleware/server-work.ts';
import type { HostHealth, HostHealthStatus } from './types.ts';

export const HEALTH_BOX_MS = 250;
export const HEALTH_TTL_MS = 5_000;
export const MAX_HEALTH_BYTES = 4 * 1024;
/** `plugins` already has these keys (`GET /api/health`); a plugin of that name cannot contribute. */
const RESERVED = new Set(['count', 'status', 'items']);

type Fn = () => unknown | Promise<unknown>;
interface Entry { fn: Fn; value?: HostHealthStatus; at: number; running?: Promise<void> }
const entries = new Map<string, Entry>();

export function createHostHealth(plugin: string): HostHealth {
  return {
    contribute(fn) {
      if (typeof fn !== 'function') throw new Error('host.health.contribute needs a function');
      if (RESERVED.has(plugin)) throw new Error(`plugin "${plugin}" cannot contribute to /api/health: plugins.${plugin} is core's own key`);
      const entry: Entry = { fn, at: 0 };
      entries.set(plugin, entry);
      return () => { if (entries.get(plugin) === entry) entries.delete(plugin); };
    },
  };
}

/** The plugin's runtime stopped (reload, uninstall, shutdown): its contribution goes with it. */
export function dropPluginHealth(plugin: string): void { entries.delete(plugin); }

const unknown = (error: string): HostHealthStatus => ({ status: 'unknown', error });

function normalise(raw: unknown): HostHealthStatus {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return unknown('health function must return an object');
  let text: string | undefined;
  try { text = JSON.stringify(raw); } catch (error) { return unknown(`result is not JSON: ${error instanceof Error ? error.message : String(error)}`); }
  if (text === undefined || text.length > MAX_HEALTH_BYTES) return unknown(`result is larger than ${MAX_HEALTH_BYTES} bytes`);
  const value = JSON.parse(text) as Record<string, unknown>;
  return typeof value.status === 'string' ? value as HostHealthStatus : { status: 'ok', ...value };
}

/**
 * Start one call (never two at once) and store its answer; resolves after at most `boxMs` whatever `fn` does. When the box
 * runs out first, `unknown` is stored, and the real answer replaces it if the function ever settles.
 */
function refresh(entry: Entry, boxMs: number, now: () => number): Promise<void> {
  const store = (value: HostHealthStatus) => { entry.value = value; entry.at = now(); };
  let running = entry.running;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let answered = false;
  if (!running) {
    const call = (async () => normalise(await inNoSpace(() => entry.fn())))().catch((error) => unknown(error instanceof Error ? error.message : String(error)));
    running = call.then((value) => { answered = true; clearTimeout(timer); store(value); if (entry.running === running) entry.running = undefined; });
    entry.running = running;
  }
  const box = new Promise<void>((resolve) => {
    timer = setTimeout(() => { if (!answered) store(unknown(`no answer within ${boxMs} ms`)); resolve(); }, boxMs);
    timer.unref?.();
  });
  return Promise.race([running, box]).then(() => clearTimeout(timer));
}

/**
 * `{ <plugin>: status }` for every contributor. Never rejects, never waits more than `boxMs` (default 250 ms).
 * A late answer of a function that timed out replaces the `unknown` once it arrives.
 */
export async function readPluginHealth(opts: { boxMs?: number; ttlMs?: number; now?: () => number } = {}): Promise<Record<string, HostHealthStatus>> {
  const { boxMs = HEALTH_BOX_MS, ttlMs = HEALTH_TTL_MS, now = Date.now } = opts;
  const waits: Promise<void>[] = [];
  for (const entry of entries.values()) {
    if (entry.value && now() - entry.at < ttlMs) continue;
    const go = refresh(entry, boxMs, now);
    if (!entry.value) waits.push(go); else void go.catch(() => undefined); // stale: answer now, the refresh lands for the next request
  }
  await Promise.all(waits);
  const out: Record<string, HostHealthStatus> = {};
  for (const [name, entry] of entries) if (entry.value) out[name] = entry.value;
  return out;
}

/** Tests: forget every contribution. */
export function resetPluginHealth(): void { entries.clear(); }
