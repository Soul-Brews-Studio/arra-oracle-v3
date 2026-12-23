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
 *
 * The same counter tells the search blend (blend.ts) in how many notes of ONE space a term stands: `noteCounts`. A count
 * there holds only the notes the caller may read, so a term that stands only in another (private) space is in 0 notes for
 * everybody else. It stops at COUNT_STOP + 1 rows: a term in more notes than that counts as standing in COUNT_STOP of them.
 */
import type { Database } from 'bun:sqlite';
import { FTS_ORIGINAL_C1 } from './fts-lookup.ts';

export const COMMON_DOCS = 50_000;
/** Where the per-space count of one word stops: every row is two index lookups (the FTS row's id, then its note's space). */
export const COUNT_STOP = 1_000;
const TTL_MS = 10 * 60_000;
// per database object, then per file: two in-memory databases never share answers, and a test that points the
// default connection at a new file starts clean
const seen = new WeakMap<object, Map<string, { at: number; value: number }>>();
type Counted = Pick<Database, 'prepare' | 'filename'>;

/** The answer under `key`, counted again when it is older than 10 minutes. */
function remembered(sqlite: Counted, key: string, count: () => number): number {
  let mine = seen.get(sqlite);
  if (!mine) seen.set(sqlite, (mine = new Map()));
  const full = `${sqlite.filename}|${key}`;
  const hit = mine.get(full);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  let value = 0;
  try { value = count(); } catch { /* no FTS table or a bad term: in no note; the caller treats it as rare */ }
  mine.set(full, { at: Date.now(), value });
  return value;
}
const phrase = (term: string) => `"${term.replace(/"/g, '""')}"`;

export function commonTerms(sqlite: Counted, limit = COMMON_DOCS): (term: string) => boolean {
  return (term) => remembered(sqlite, `${limit}|${term}`, () => {
    const row = sqlite.prepare(`SELECT count(*) AS n FROM (SELECT 1 FROM oracle_fts WHERE oracle_fts MATCH ? LIMIT ${limit + 1})`)
      .get(phrase(term)) as { n: number } | null;
    return (row?.n ?? 0) > limit ? 1 : 0;
  }) === 1;
}

/** One space as SQL over `d` (oracle_documents), and a name for it that no other space has. */
export interface CountedSpace { key: string; sql: string; params: string[] }
export interface NoteCounts {
  /** notes of the space */
  notes: number;
  /**
   * Notes of the space that the index finds for this MATCH phrase, up to `stop`. With `typed` (a name, lowercased) only
   * those whose text holds it as it is typed, signs included: the phrase is the quick filter, and of its first `stop` + 1
   * hits the text is read. Where the phrase finds nothing, nothing is read.
   */
  holding: (match: string, typed?: string) => number;
}

export function noteCounts(sqlite: Counted, space: CountedSpace, stop = COUNT_STOP): NoteCounts {
  const key = `space ${space.key}|${stop}`;
  const hits = (text: string) => `SELECT ${text} AS text FROM oracle_fts f JOIN oracle_fts_content c ON c.id = f.rowid
    JOIN oracle_documents d ON d.id = c.c0 WHERE oracle_fts MATCH ? AND ${space.sql} LIMIT ${stop + 1}`;
  return {
    get notes() {
      return remembered(sqlite, `${key}|notes`, () => (sqlite.prepare(`SELECT count(*) AS n FROM oracle_documents d WHERE ${space.sql}`)
        .get(...space.params) as { n: number }).n);
    },
    holding: (match, typed) => remembered(sqlite, `${key}|match ${match}|${typed ?? ''}`, () => {
      const row = typed === undefined
        ? sqlite.prepare(`SELECT count(*) AS n FROM (${hits('1')})`).get(match, ...space.params)
        : sqlite.prepare(`SELECT count(*) AS n FROM (${hits(FTS_ORIGINAL_C1)}) WHERE instr(lower(text), ?) > 0`).get(match, ...space.params, typed);
      return Math.min(stop, (row as { n: number }).n);
    }),
  };
}
