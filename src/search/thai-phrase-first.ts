/**
 * A question that is one Thai run: the notes holding it word for word come first, in their own bm25 order (#3436).
 *
 * The words are ORed in beside the phrase, and bm25 alone then prefers a short note with the words scattered to a long
 * note with the exact phrase. So the caller's own statement runs twice, with another MATCH text and the same filters
 * (space, tier, type, project, tag, as-of): the phrase alone, then phrase OR words. Both are `ORDER BY rank LIMIT`,
 * which FTS5 answers in rank order; an expression in ORDER BY made SQLite read and sort every matching note.
 *
 * Paging: both lists are read from the top to offset + limit, joined, then cut. When fewer phrase holders than that
 * come back they are all of them, so the first offset + limit rows of the wide list hold enough other notes to fill the
 * page. The cost grows with the offset; the HTTP route and the MCP tool ask for a pool of at most a few hundred rows.
 *
 * Each row is marked as a phrase holder or a words-only note, for the hybrid fusion (thai-word-hits.ts).
 */
import { soleThaiPhrase } from './fts-text.ts';
import { markPhrase } from './thai-word-hits.ts';

/** `run` is the caller's statement; `key` names its raw bm25 column (negative, lower is better). */
export function thaiPhraseFirst<K extends string, T extends { id: string } & Record<K, number>>(
  query: string, match: string, limit: number, offset: number, key: K,
  run: (match: string, limit: number, offset: number) => T[],
): T[] {
  const phrase = soleThaiPhrase(query);
  // No words beside the phrase (all too common, or one character): the query is the phrase already.
  if (!phrase || match === phrase) return run(match, limit, offset);
  const depth = offset + limit;
  const holders = run(phrase, depth, 0);
  if (!holders.length) return run(match, limit, offset).map((row) => markPhrase(row, null));
  const wide = run(match, holders.length < depth ? depth : 1, 0);
  // Below the best wide rank, so scores fall in the order shown and a hybrid merge keeps it. The same on every page.
  const best = wide[0]?.[key] ?? 0;
  const held = new Set(holders.map((row) => row.id));
  return [...holders.map((row) => markPhrase({ ...row, [key]: row[key] + best }, row[key])),
    ...wide.filter((row) => !held.has(row.id)).map((row) => markPhrase(row, null))]
    .slice(offset, depth);
}
