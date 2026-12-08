/**
 * Plugins that exist but are not installed (#3126). One static JSON file is the registry:
 *
 *   { "version": 1, "plugins": [{ "name", "repo": "owner/repo", "provides": [...], "description", "minArra" }] }
 *
 * Its URL is `ORACLE_PLUGIN_INDEX` (default: a raw file in the Soul-Brews-Studio/arra-plugins repo, which may not
 * exist yet). It is fetched at most once an hour and kept on disk under the oracle data dir; when the fetch fails the
 * last good copy answers, and when there is none the list is empty with a warning. Nothing here throws to a caller.
 *
 * An index entry is a pointer, never a manifest: only name, repo, provides, description and minArra are read, each
 * checked, and nothing is installed or run. Installing still goes through src/catalog/install.ts, which clones the repo
 * and validates its own plugin.json.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { providesMatch } from '../plugins/provides.ts';
import { ORACLE_DATA_DIR_NAME } from '../const.ts';
import { BUILTIN_PLUGINS } from './builtin.ts';
import { githubSource } from './install.ts';
import { installedPlugins } from './installed.ts';

export const DEFAULT_PLUGIN_INDEX = 'https://raw.githubusercontent.com/Soul-Brews-Studio/arra-plugins/main/index.json';
export const INDEX_TTL_MS = 60 * 60 * 1000;
const RETRY_AFTER_FAIL_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const MAX_BYTES = 1_000_000;
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export interface IndexEntry { name: string; repo: string; provides: string[]; description: string; minArra?: string }
/** `source` is what to hand to POST /api/plugins/install (the repo, owner/repo). */
export interface AvailablePlugin extends IndexEntry { installed: false; source: string }
export interface IndexResult {
  entries: IndexEntry[];
  warnings: string[];
  url: string;
  /** network: just fetched. cache: a copy under an hour old. stale: the fetch failed, an older copy answered. none: nothing. */
  from: 'network' | 'cache' | 'stale' | 'none';
  fetchedAt?: string;
}

export function indexUrl(): string { return process.env.ORACLE_PLUGIN_INDEX?.trim() || DEFAULT_PLUGIN_INDEX; }
export function indexCachePath(): string {
  return join(process.env.ORACLE_DATA_DIR?.trim() || join(homedir(), ORACLE_DATA_DIR_NAME), 'plugin-index-cache.json');
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Entries that pass the checks (a name, an owner/repo GitHub source), the rest counted. Pointer fields only. */
export function parseIndexEntries(raw: unknown): { entries: IndexEntry[]; skipped: number } | null {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.plugins)) return null;
  const entries: IndexEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.plugins) {
    const name = isRecord(item) ? text(item.name, 64) : '';
    const repo = isRecord(item) ? text(item.repo, 140) : '';
    if (!isRecord(item) || !NAME.test(name) || !REPO.test(repo) || !githubSource(repo) || seen.has(name)) continue;
    seen.add(name);
    const provides = Array.isArray(item.provides) ? [...new Set(item.provides.map((v) => text(v, 40)).filter(Boolean))] : [];
    entries.push({ name, repo, provides, description: text(item.description, 500), ...(text(item.minArra, 40) ? { minArra: text(item.minArra, 40) } : {}) });
  }
  return { entries, skipped: raw.plugins.length - entries.length };
}

interface CacheFile { url: string; fetchedAt: number; entries: IndexEntry[] }

function readCache(url: string): CacheFile | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(indexCachePath(), 'utf8'));
    if (!isRecord(raw) || raw.url !== url || typeof raw.fetchedAt !== 'number') return null;
    const parsed = parseIndexEntries({ version: 1, plugins: raw.entries });
    return parsed ? { url, fetchedAt: raw.fetchedAt, entries: parsed.entries } : null;
  } catch { return null; }
}

function writeCache(file: CacheFile): void {
  try {
    const path = indexCachePath();
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(file));
    renameSync(tmp, path);
  } catch { /* a cache that cannot be written only costs a fetch next time */ }
}

async function fetchIndex(url: string): Promise<{ entries: IndexEntry[]; skipped: number }> {
  if (!/^https?:\/\//i.test(url)) throw new Error('ORACLE_PLUGIN_INDEX must be an http(s) URL');
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.text();
  if (body.length > MAX_BYTES) throw new Error('index is larger than 1 MB');
  let json: unknown;
  try { json = JSON.parse(body); } catch { throw new Error('index is not JSON'); }
  const parsed = parseIndexEntries(json);
  if (!parsed) throw new Error('index is malformed (expected {"version":1,"plugins":[...]})');
  return parsed;
}

const inflight = new Map<string, Promise<IndexResult>>();
const failedAt = new Map<string, number>();
/** Forget in-memory state (tests): the failure memo and any fetch in flight. The disk cache stays. */
export function forgetIndexMemo(): void { inflight.clear(); failedAt.clear(); }

async function load(url: string, now: number): Promise<IndexResult> {
  const cached = readCache(url);
  const when = (at: number) => new Date(at).toISOString();
  if (cached && now - cached.fetchedAt >= 0 && now - cached.fetchedAt < INDEX_TTL_MS) {
    return { entries: cached.entries, warnings: [], url, from: 'cache', fetchedAt: when(cached.fetchedAt) };
  }
  const fallback = (why: string): IndexResult => cached
    ? { entries: cached.entries, warnings: [`plugin index not refreshed (${why}); showing the copy from ${when(cached.fetchedAt)}`], url, from: 'stale', fetchedAt: when(cached.fetchedAt) }
    : { entries: [], warnings: [`plugin index unavailable (${why}): ${url}`], url, from: 'none' };
  const lastFail = failedAt.get(url);
  if (lastFail !== undefined && now - lastFail < RETRY_AFTER_FAIL_MS) return fallback('the last fetch just failed');
  try {
    const { entries, skipped } = await fetchIndex(url);
    failedAt.delete(url);
    writeCache({ url, fetchedAt: now, entries });
    return { entries, warnings: skipped ? [`plugin index: ${skipped} invalid entr${skipped === 1 ? 'y' : 'ies'} skipped`] : [], url, from: 'network', fetchedAt: when(now) };
  } catch (error) {
    failedAt.set(url, now);
    return fallback(error instanceof Error ? error.message : String(error));
  }
}

/** The index: from disk under an hour old, else fetched; the last good copy when the fetch fails. Never throws. */
export async function loadIndex(options: { now?: number } = {}): Promise<IndexResult> {
  const url = indexUrl();
  const now = options.now ?? Date.now();
  const running = inflight.get(url);
  if (running) return running;
  const job = load(url, now).catch((error): IndexResult => ({ entries: [], warnings: [`plugin index failed: ${String(error)}`], url, from: 'none' }))
    .finally(() => { inflight.delete(url); });
  inflight.set(url, job);
  return job;
}

export interface AvailableAnswer { plugins: AvailablePlugin[]; count: number; warnings: string[]; index: { url: string; from: IndexResult['from']; fetchedAt?: string } }

/** Index entries that are not installed (nor built in), each with `installed: false` and the `source` to install from. */
export async function availablePlugins(filter: { provides?: string; q?: string } = {}): Promise<AvailableAnswer> {
  const result = await loadIndex();
  const have = new Set<string>(BUILTIN_PLUGINS.map((plugin) => plugin.name));
  const warnings = [...result.warnings];
  try { for (const plugin of installedPlugins()) have.add(plugin.def.name); } catch (error) { warnings.push(`installed plugins not read: ${String(error)}`); }
  const q = filter.q?.trim().toLowerCase();
  const plugins = result.entries
    .filter((entry) => !have.has(entry.name) && providesMatch(entry.provides, filter.provides))
    .filter((entry) => !q || `${entry.name} ${entry.description} ${entry.provides.join(' ')}`.toLowerCase().includes(q))
    .map((entry): AvailablePlugin => ({ ...entry, installed: false, source: entry.repo }));
  return { plugins, count: plugins.length, warnings, index: { url: result.url, from: result.from, ...(result.fetchedAt ? { fetchedAt: result.fetchedAt } : {}) } };
}
