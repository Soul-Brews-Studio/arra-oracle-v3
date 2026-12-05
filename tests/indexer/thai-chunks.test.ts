// ORACLE_THAI_CHUNKS=1: a long Thai line is cut between sentences, from ends cached before chunking.
import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { chunkText } from '../../src/indexer/chunker.ts';
import type { OpenThai } from '../../src/nlp/openthai/index.ts';
import { cachedEnds, primeThaiSegments, resetThaiSegmentsForTests, splitThaiLine } from '../../src/nlp/thai-chunks.ts';

const saved = process.env.ORACLE_THAI_CHUNKS;
const S = ['ฝนตกหนักมากในจังหวัดเชียงใหม่เมื่อวานนี้ ', 'ถนนหลายสายมีน้ำท่วมขัง ', 'กรมอุตุนิยมวิทยาประกาศเตือนให้ระวัง '];
const line = S.join('').repeat(3).trim();

// A stand-in for the model: a sentence ends after each of the S pieces.
const model = { analyze: async (texts: string[]) => texts.map((t) => {
  const ends: number[] = [];
  let at = 0;
  while (at < t.length) { const s = S.find((x) => t.startsWith(x.trim(), at)); if (!s) break; at = Math.min(t.length, at + s.length); ends.push(at); }
  const spans = ends.map((end, i) => ({ start: i ? ends[i - 1] : 0, end, text: '' }));
  return { words: [], sentences: spans, clauses: spans, entities: [] };
}) } as unknown as OpenThai;

beforeEach(() => { resetThaiSegmentsForTests(); process.env.ORACLE_THAI_CHUNKS = '1'; });
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_THAI_CHUNKS; else process.env.ORACLE_THAI_CHUNKS = saved; });

test('primed lines are cut at sentence ends, every piece within the limit, nothing lost', async () => {
  const sqlite = new Database(':memory:');
  sqlite.exec('CREATE TABLE oracle_thai_segments (text_hash TEXT PRIMARY KEY, sentence_ends TEXT NOT NULL, clause_ends TEXT NOT NULL, created_at INTEGER NOT NULL)');
  expect(await primeThaiSegments(sqlite, [line], 100, model)).toBe(1);

  const pieces = splitThaiLine(line, 100)!;
  expect(pieces.join('')).toBe(line);
  expect(pieces.every((p) => p.length <= 100)).toBe(true);
  expect(pieces.every((p) => S.some((s) => p.trimEnd().endsWith(s.trim())))).toBe(true);
  expect(chunkText(line, 100).map((c) => c.content)).toEqual(pieces);

  resetThaiSegmentsForTests();                       // a later process reads the ends back from the table
  await primeThaiSegments(sqlite, [], 100, model);   // (registers the table, primes nothing)
  expect(cachedEnds(line)?.sentenceEnds.length).toBeGreaterThan(3);
});

test('off, or not primed: the chunker cuts every N characters as before', () => {
  expect(splitThaiLine(line, 100)).toBeNull();
  delete process.env.ORACLE_THAI_CHUNKS;
  expect(chunkText(line, 100).every((c, i, all) => i === all.length - 1 || c.content.length === 100)).toBe(true);
});
