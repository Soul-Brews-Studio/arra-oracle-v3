/** One HTTP fetch of a plugin index file, checked and parsed. Throws a short reason on any failure. */
import { parseIndexEntries, type IndexEntry } from './index-parse.ts';

const FETCH_TIMEOUT_MS = 5000;
const MAX_BYTES = 1_000_000;

export async function fetchIndex(url: string): Promise<{ entries: IndexEntry[]; skipped: number }> {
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
