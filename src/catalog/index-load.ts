/** One plugin index, loaded: from disk under an hour old, else fetched; the last good copy when the fetch fails. */
import { SERVER_CREDENTIAL_ENV } from './index-config.ts';
import { readCache, writeCache } from './index-cache.ts';
import { fetchIndex, mask } from './index-fetch.ts';
import type { IndexEntry } from './index-parse.ts';
import { redactUrl, type IndexSource } from './index-sources.ts';

export const INDEX_TTL_MS = 60 * 60 * 1000;
const RETRY_AFTER_FAIL_MS = 60 * 1000;

export interface IndexResult {
  name: string;
  origin: IndexSource['origin'];
  /** The source has a tokenEnv: it is a private index. */
  private: boolean;
  entries: IndexEntry[];
  warnings: string[];
  url: string;
  /** network: just fetched. cache: a copy under an hour old. stale: the fetch failed, an older copy answered. none: nothing. */
  from: 'network' | 'cache' | 'stale' | 'none';
  fetchedAt?: string;
}

const inflight = new Map<string, Promise<IndexResult>>();
const failedAt = new Map<string, number>();
/** Forget in-memory state (tests): the failure memo and any fetch in flight. The disk cache stays. */
export function forgetIndexMemo(): void { inflight.clear(); failedAt.clear(); }

async function load(source: IndexSource, token: string | undefined, now: number): Promise<IndexResult> {
  const { name, url } = source;
  const isPrivate = !!source.tokenEnv;
  const shown = redactUrl(url);
  const cached = readCache(url);
  const when = (at: number) => new Date(at).toISOString();
  if (cached && now - cached.fetchedAt >= 0 && now - cached.fetchedAt < INDEX_TTL_MS) {
    return { name, origin: source.origin, private: isPrivate, entries: cached.entries, warnings: [], url: shown, from: 'cache', fetchedAt: when(cached.fetchedAt) };
  }
  const fallback = (why: string): IndexResult => cached
    ? { name, origin: source.origin, private: isPrivate, entries: cached.entries, warnings: [`plugin index not refreshed (${why}); showing the copy from ${when(cached.fetchedAt)}`], url: shown, from: 'stale', fetchedAt: when(cached.fetchedAt) }
    : { name, origin: source.origin, private: isPrivate, entries: [], warnings: [`plugin index unavailable (${why}): ${shown}`], url: shown, from: 'none' };
  const lastFail = failedAt.get(url);
  if (lastFail !== undefined && now - lastFail < RETRY_AFTER_FAIL_MS) return fallback('the last fetch just failed');
  try {
    const { entries, skipped } = await fetchIndex(url, token);
    failedAt.delete(url);
    writeCache(url, { fetchedAt: now, entries });
    return { name, origin: source.origin, private: isPrivate, entries, warnings: skipped ? [`plugin index: ${skipped} invalid entr${skipped === 1 ? 'y' : 'ies'} skipped`] : [], url: shown, from: 'network', fetchedAt: when(now) };
  } catch (error) {
    failedAt.set(url, now);
    return fallback(mask(mask(error instanceof Error ? error.message : String(error), token).split(url).join(shown), token));
  }
}

/** The token a source asks for: its value from the environment, and a warning (naming the variable only) when it is unset. */
function tokenFor(source: IndexSource): { token?: string; warning?: string } {
  if (!source.tokenEnv) return {};
  if (SERVER_CREDENTIAL_ENV.test(source.tokenEnv)) return { warning: `${source.tokenEnv} names a server credential and is never sent; the index "${source.name}" is fetched without a token` };
  const token = process.env[source.tokenEnv]?.trim();
  return token ? { token } : { warning: `${source.tokenEnv} is not set; the private index "${source.name}" is fetched without a token` };
}

/** One index: from disk under an hour old, else fetched; the last good copy when the fetch fails. Never throws. */
export async function loadIndex(source: IndexSource, options: { now?: number } = {}): Promise<IndexResult> {
  const now = options.now ?? Date.now();
  const { token, warning } = tokenFor(source);
  const withWarning = (result: IndexResult): IndexResult => (warning ? { ...result, warnings: [warning, ...result.warnings] } : result);
  const running = inflight.get(source.url);
  if (running) return running.then(withWarning);
  const job = load(source, token, now)
    .catch((error): IndexResult => ({ name: source.name, origin: source.origin, private: !!source.tokenEnv, entries: [], warnings: [mask(`plugin index failed: ${String(error)}`, token)], url: redactUrl(source.url), from: 'none' }))
    .finally(() => { inflight.delete(source.url); });
  inflight.set(source.url, job);
  return job.then(withWarning);
}
