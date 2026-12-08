/**
 * Which query terms are too common to OR into a search (2026-12-08).
 *
 * "mawjs-oracle" became `"mawjs oracle" OR "mawjs" OR "oracle"`, and "oracle" is in 407,911 of the 524,191
 * documents of an oracle vault: ranking that many matches held the one server thread for 12-15 s (55 s once), and
 * the top results were docs that only said "oracle". A term in more than COMMON_DOCS documents is common; the
 * query builder then leaves it out of the OR clause whenever another term is not common (phrases keep it), so the
 * query above becomes `"mawjs oracle" OR "mawjs"`. A query of only common terms is left as it was.
 *
 * Counting stops at COMMON_DOCS + 1 rows (a few ms), and each answer is kept 10 minutes per database.
 */
import type { Database } from 'bun:sqlite';

export const COMMON_DOCS = 50_000;
const TTL_MS = 10 * 60_000;
// per database object, then per file: two in-memory databases never share answers, and a test that points the
// default connection at a new file starts clean
const seen = new WeakMap<object, Map<string, { at: number; common: boolean }>>();

export function commonTerms(sqlite: Pick<Database, 'prepare' | 'filename'>, limit = COMMON_DOCS): (term: string) => boolean {
  let mine = seen.get(sqlite);
  if (!mine) seen.set(sqlite, (mine = new Map()));
  const cache = mine;
  return (term) => {
    const key = `${sqlite.filename}|${limit}|${term}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.common;
    let common = false;
    try {
      const row = sqlite.prepare(`SELECT count(*) AS n FROM (SELECT 1 FROM oracle_fts WHERE oracle_fts MATCH ? LIMIT ${limit + 1})`)
        .get(`"${term.replace(/"/g, '""')}"`) as { n: number } | null;
      common = (row?.n ?? 0) > limit;
    } catch { /* no FTS table or a bad term: treat it as rare, the query stays as it was */ }
    cache.set(key, { at: Date.now(), common });
    return common;
  };
}
