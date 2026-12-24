/** The second half of `arra friend`: is everything I read still found? Up to 50 of the person's own notes, each asked for with the four rarest of its own words. It says nothing of understanding. */
import { sqlite } from '@/db/index.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';
import { getJson, type Hit } from '../ask.ts';
import { quietly } from '../app.ts';
import { bigWords } from '../small-words.ts';

export interface OwnNotes { all: number; asked: number; found: number; ms: number; lost: string[] }
const SAMPLE = 50;

export async function ownNotes(): Promise<OwnNotes> {
  const rows = sqlite.query(`SELECT min(d.id) AS id, d.source_file AS f FROM oracle_documents d WHERE d.superseded_by IS NULL${openRows(sqlite)} GROUP BY d.source_file ORDER BY f`).all() as Array<{ id: string; f: string }>;
  const step = Math.max(1, rows.length / SAMPLE), some = Array.from({ length: Math.min(SAMPLE, rows.length) }, (_, n) => rows[Math.floor(n * step)]!), out: OwnNotes = { all: rows.length, asked: 0, found: 0, ms: 0, lost: [] }, times: number[] = [];
  const holding = sqlite.query('SELECT count(*) AS n FROM oracle_fts WHERE oracle_fts MATCH ?'), often = (word: string) => { try { return (holding.get(`"${word.replaceAll('"', '')}"`) as { n: number }).n || Infinity; } catch { return Infinity; } };
  for (const { id, f } of some) {
    const words = bigWords((sqlite.prepare(FTS_CONTENT_BY_ID).get(id) as { content: string } | null)?.content ?? '').slice(0, 40).map((word) => [word, often(word)] as const).sort((a, b) => a[1] - b[1]).slice(0, 4).map(([word]) => word);
    if (words.length < 2) continue;
    const started = performance.now(), { results = [] } = await quietly(() => getJson<{ results?: Hit[] }>(`/api/search?limit=10&q=${encodeURIComponent(words.join(' '))}`));
    times.push(performance.now() - started); out.asked++;
    if (results.some((hit) => hit.source_file === f)) out.found++; else out.lost.push(f);
  }
  out.ms = times.sort((a, b) => a - b)[times.length >> 1] ?? 0;
  return out;
}
