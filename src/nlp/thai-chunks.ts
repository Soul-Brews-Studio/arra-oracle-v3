// Sentence-aware cuts for long Thai lines (ORACLE_THAI_CHUNKS=1). The chunker (src/indexer/chunker.ts) cuts a
// line longer than a chunk every N characters, which for Thai (no spaces, few newlines) lands mid-word and
// mid-sentence, and the vector of each piece is the worse for it. With this on, the line is cut at the last
// sentence end that fits, else a clause end, else a word boundary. The ends come from OpenThai, run before
// chunking (primeThaiSegments, async) and cached in oracle_thai_segments so every later chunking of the same
// line, on any path, cuts the same way without running the model.
import type { Database } from 'bun:sqlite';
import { getOpenThai, hasThai, thaiNlpConfig, type ThaiAnalyzer } from './openthai/index.ts';

type Ends = { sentenceEnds: number[]; clauseEnds: number[] };
const memory = new Map<string, Ends>();
const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
let reader: Database | null = null;

const hashOf = (line: string) => Bun.hash(line).toString(16);

export function thaiChunksEnabled(env: Record<string, string | undefined> = process.env): boolean { return thaiNlpConfig(env).chunks; }

/** The cached sentence/clause ends of a line (UTF-16 offsets), or null. */
export function cachedEnds(line: string): Ends | null {
  const h = hashOf(line), hit = memory.get(h);
  if (hit || !reader) return hit ?? null;
  try {
    const row = reader.query<{ s: string; c: string }, [string]>('SELECT sentence_ends AS s, clause_ends AS c FROM oracle_thai_segments WHERE text_hash = ?').get(h);
    if (!row) return null;
    const ends = { sentenceEnds: JSON.parse(row.s) as number[], clauseEnds: JSON.parse(row.c) as number[] };
    memory.set(h, ends);
    return ends;
  } catch { return null; }
}

/** Run the model on the long Thai lines of these texts that have no cached ends yet, and cache them. */
export async function primeThaiSegments(sqlite: Database, texts: string[], maxChars: number, model?: ThaiAnalyzer | null): Promise<number> {
  if (!thaiChunksEnabled() && model === undefined) return 0;
  reader = sqlite;
  const lines = [...new Set(texts.flatMap((t) => t.replace(/\r\n?/g, '\n').split('\n')))]
    .filter((l) => l.length > maxChars && hasThai(l) && !cachedEnds(l));
  if (lines.length === 0) return 0;
  const nlp = model === undefined ? await getOpenThai() : model;
  if (!nlp) return 0;
  const insert = sqlite.query('INSERT OR REPLACE INTO oracle_thai_segments (text_hash, sentence_ends, clause_ends, created_at) VALUES (?, ?, ?, ?)');
  for (let k = 0; k < lines.length; k += 16) {
    const batch = lines.slice(k, k + 16), got = await nlp.analyze(batch, { sentences: true });
    batch.forEach((line, i) => {
      const ends = { sentenceEnds: got[i].sentences.map((s) => s.end), clauseEnds: got[i].clauses.map((c) => c.end) };
      memory.set(hashOf(line), ends);
      try { insert.run(hashOf(line), JSON.stringify(ends.sentenceEnds), JSON.stringify(ends.clauseEnds), Date.now()); } catch { /* table missing: memory only */ }
    });
  }
  return lines.length;
}

/** Pieces of a long line, each at most maxChars, cut at the best boundary that fits; null when this line has
 * no cached ends (the chunker then cuts as before). */
export function splitThaiLine(line: string, maxChars: number): string[] | null {
  if (!thaiChunksEnabled()) return null;
  const ends = cachedEnds(line);
  if (!ends) return null;
  const words = [...segmenter.segment(line)].map((s) => s.index).filter((i) => i > 0);
  const out: string[] = [];
  let pos = 0;
  while (line.length - pos > maxChars) {
    const limit = pos + maxChars, best = (xs: number[], floor: number) => xs.filter((x) => x > floor && x <= limit).pop();
    const cut = best(ends.sentenceEnds, pos + maxChars / 2) ?? best(ends.clauseEnds, pos + maxChars / 4) ?? best(ends.sentenceEnds, pos)
      ?? best(ends.clauseEnds, pos) ?? best(words, pos) ?? limit;
    out.push(line.slice(pos, cut));
    pos = cut;
  }
  out.push(line.slice(pos));
  return out.filter((p) => p.trim());
}

export function resetThaiSegmentsForTests(): void { memory.clear(); reader = null; }
