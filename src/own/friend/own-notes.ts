/**
 * Is everything a person gave me still found? Up to 50 of their notes, each asked for with the four rarest of its own words. It says whether something is
 * lost, and nothing of whether I understand what they mean: for that there are their own questions (own-questions.ts).
 */
import { sqlite } from '@/db/index.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';
import { unlogged } from '@/server/logging.ts';
import { quietly } from '../app.ts';
import { getJson, type Hit } from '../ask.ts';
import { bigWords } from '../small-words.ts';

export interface OwnNotes {
  asked: number;
  /** The names of those that were not among the first ten. */
  lost: string[];
  /** ms for each. */
  times: number[];
}
const SOME = 50, WORDS = 4;

/** How many pieces hold a word, counted up to 200: then it is common. A word the search cannot be asked for is as good as in every one. */
function holding(word: string): number {
  const all = sqlite.query('SELECT count(*) AS n FROM (SELECT 1 FROM oracle_fts WHERE oracle_fts MATCH ? LIMIT 200)');
  try { return (all.get(`"${word.replaceAll('"', '')}"`) as { n: number }).n || Infinity; } catch { return Infinity; }
}
function rarestWords(id: string): string[] {
  const text = (sqlite.prepare(FTS_CONTENT_BY_ID).get(id) as { content: string } | null)?.content ?? '';
  const known = bigWords(text).slice(0, 40).map((word) => ({ word, in: holding(word) }));
  return known.sort((a, b) => a.in - b.in).slice(0, WORDS).map(({ word }) => word);
}

export async function ownNotes(): Promise<OwnNotes> {
  const open = `d.superseded_by IS NULL${openRows(sqlite)}`, out: OwnNotes = { asked: 0, lost: [], times: [] };
  const each = sqlite.query(`SELECT min(d.id) AS id, d.source_file AS f FROM oracle_documents d WHERE ${open} GROUP BY f ORDER BY f`);
  const all = each.all() as Array<{ id: string; f: string }>, every = Math.max(1, all.length / SOME);
  for (let n = 0; n < all.length; n += every) {
    const { id, f } = all[Math.floor(n)]!, words = rarestWords(id);
    if (words.length < 2) continue;
    const started = performance.now(), route = `/api/search?limit=10&q=${encodeURIComponent(words.join(' '))}`;
    const { results = [] } = await quietly(() => unlogged(() => getJson<{ results?: Hit[] }>(route)));
    out.times.push(performance.now() - started);
    out.asked++;
    if (!results.some((hit) => hit.source_file === f)) out.lost.push(f);
  }
  return out;
}
