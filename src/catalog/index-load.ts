/** One plugin index, loaded: from disk under an hour old, else fetched; the last good copy when the fetch fails. */
import { readCache, writeCache } from './index-cache.ts';
import { fetchIndex } from './index-fetch.ts';
import type { IndexEntry } from './index-parse.ts';
import { redactUrl, type IndexSource } from './index-sources.ts';

export const INDEX_TTL_MS = 60 * 60 * 1000;
const RETRY_AFTER_FAIL_MS = 60 * 1000;

export interface IndexResult {
  name: string;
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

async function load(source: IndexSource, now: number): Promise<IndexResult> {
  const { name, url } = source;
  const shown = redactUrl(url);
  const cached = readCache(url);
  const when = (at: number) => new Date(at).toISOString();
  if (cached && now - cached.fetchedAt >= 0 && now - cached.fetchedAt < INDEX_TTL_MS) {
    return { name, entries: cached.entries, warnings: [], url: shown, from: 'cache', fetchedAt: when(cached.fetchedAt) };
  }
  const fallback = (why: string): IndexResult => cached
    ? { name, entries: cached.entries, warnings: [`plugin index not refreshed (${why}); showing the copy from ${when(cached.fetchedAt)}`], url: shown, from: 'stale', fetchedAt: when(cached.fetchedAt) }
    : { name, entries: [], warnings: [`plugin index unavailable (${why}): ${shown}`], url: shown, from: 'none' };
  const lastFail = failedAt.get(url);
  if (lastFail !== undefined && now - lastFail < RETRY_AFTER_FAIL_MS) return fallback('the last fetch just failed');
  try {
    const { entries, skipped } = await fetchIndex(url);
    failedAt.delete(url);
    writeCache(url, { fetchedAt: now, entries });
    return { name, entries, warnings: skipped ? [`plugin index: ${skipped} invalid entr${skipped === 1 ? 'y' : 'ies'} skipped`] : [], url: shown, from: 'network', fetchedAt: when(now) };
  } catch (error) {
    failedAt.set(url, now);
    return fallback(error instanceof Error ? error.message : String(error));
  }
}

/** One index: from disk under an hour old, else fetched; the last good copy when the fetch fails. Never throws. */
export async function loadIndex(source: IndexSource, options: { now?: number } = {}): Promise<IndexResult> {
  const now = options.now ?? Date.now();
  const running = inflight.get(source.url);
  if (running) return running;
  const job = load(source, now).catch((error): IndexResult => ({ name: source.name, entries: [], warnings: [`plugin index failed: ${String(error)}`], url: redactUrl(source.url), from: 'none' }))
    .finally(() => { inflight.delete(source.url); });
  inflight.set(source.url, job);
  return job;
}
