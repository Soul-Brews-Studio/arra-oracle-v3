/**
 * Optional plugin discovery by GitHub topic (#3126 Part C). Off unless ORACLE_PLUGIN_TOPIC_SEARCH=1: with it off this
 * module makes no request at all. On, it asks the public GitHub search API for repositories tagged `arra-plugin` or
 * `arra-embedder` (one request per topic, with GITHUB_TOKEN as a bearer token when it is set, sent to api.github.com
 * only), keeps the answer in memory for an hour, and hands back index-shaped entries that available.ts merges after the
 * static indexes (which win on a name or repo clash) with `index: "topic"`.
 *
 * A topic hit is a pointer like an index entry: name (the repo name, lower-cased), repo, description, and `provides`
 * (`embedder` for the arra-embedder topic). Nothing is installed or trusted; install validates the repo's plugin.json.
 * A network failure or a rate limit is never an error: no entries plus a warning, retried after a minute.
 */
import { githubSource } from './github-source.ts';
import { isRecord, text, type IndexEntry } from './index-parse.ts';

export const TOPICS = ['arra-plugin', 'arra-embedder'] as const;
/** The `index` a topic hit carries in the available answer. */
export const TOPIC_INDEX = 'topic';
export const TOPIC_TTL_MS = 60 * 60 * 1000;
const RETRY_AFTER_FAIL_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const API = 'https://api.github.com/search/repositories';
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export interface TopicResult { entries: IndexEntry[]; warnings: string[]; from: 'network' | 'cache' | 'none'; fetchedAt?: string }

export const topicSearchEnabled = (): boolean => process.env.ORACLE_PLUGIN_TOPIC_SEARCH?.trim() === '1';

let memo: { at: number; entries: IndexEntry[] } | undefined;
let failedAt: number | undefined;
let inflight: Promise<TopicResult> | undefined;
/** Forget the in-memory answer and failure memo (tests). */
export function forgetTopicMemo(): void { memo = undefined; failedAt = undefined; inflight = undefined; }

/** One search response -> entries; repos that are archived, unnamed or not a plain owner/repo are skipped. */
export function parseTopicItems(raw: unknown, topic: string): IndexEntry[] {
  if (!isRecord(raw) || !Array.isArray(raw.items)) throw new Error('unexpected search answer');
  const out: IndexEntry[] = [];
  for (const item of raw.items) {
    if (!isRecord(item) || item.archived === true) continue;
    const repo = text(item.full_name, 140);
    const name = text(item.name, 64).toLowerCase();
    if (!NAME.test(name) || !githubSource(repo) || repo.split('/').length !== 2) continue;
    const topics = Array.isArray(item.topics) ? item.topics : [topic];
    const provides = topics.includes('arra-embedder') ? ['embedder'] : [];
    out.push({ name, repo, provides, description: text(item.description, 500) });
  }
  return out;
}

async function searchOne(topic: string, token: string | undefined): Promise<IndexEntry[]> {
  const url = `${API}?q=${encodeURIComponent(`topic:${topic}`)}&per_page=50`;
  const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'user-agent': 'arra-oracle', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (res.status === 403 || res.status === 429) throw new Error(`rate limited (HTTP ${res.status})`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseTopicItems(await res.json(), topic);
}

async function search(now: number): Promise<TopicResult> {
  const token = process.env.GITHUB_TOKEN?.trim() || undefined;
  try {
    const seen = new Map<string, IndexEntry>();
    for (const topic of TOPICS) {
      for (const entry of await searchOne(topic, token)) {
        const had = seen.get(entry.name);
        if (!had) seen.set(entry.name, entry);
        else if (had.repo === entry.repo) had.provides = [...new Set([...had.provides, ...entry.provides])];
      }
    }
    memo = { at: now, entries: [...seen.values()] };
    failedAt = undefined;
    return { entries: memo.entries, warnings: [], from: 'network', fetchedAt: new Date(now).toISOString() };
  } catch (error) {
    failedAt = now;
    const why = error instanceof Error ? error.message : String(error);
    return { entries: [], warnings: [`GitHub topic search unavailable (${token ? why.split(token).join('***') : why}); showing the plugin indexes only`], from: 'none' };
  }
}

/** The topic hits, from memory under an hour old, else searched. Never throws; makes no request when the flag is off. */
export async function searchPluginTopics(options: { now?: number } = {}): Promise<TopicResult> {
  if (!topicSearchEnabled()) return { entries: [], warnings: [], from: 'none' };
  const now = options.now ?? Date.now();
  if (memo && now - memo.at >= 0 && now - memo.at < TOPIC_TTL_MS) return { entries: memo.entries, warnings: [], from: 'cache', fetchedAt: new Date(memo.at).toISOString() };
  if (failedAt !== undefined && now - failedAt < RETRY_AFTER_FAIL_MS) return { entries: [], warnings: ['GitHub topic search unavailable (the last search just failed); showing the plugin indexes only'], from: 'none' };
  if (!inflight) inflight = search(now).finally(() => { inflight = undefined; });
  return inflight;
}
