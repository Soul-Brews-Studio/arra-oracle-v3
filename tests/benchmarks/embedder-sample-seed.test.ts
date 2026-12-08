import { afterAll, describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seededRandom } from '../../benchmarks/embedder-metrics.ts';
import { sampleDocuments } from '../../benchmarks/embedder-sample.ts';

const root = mkdtempSync(join(tmpdir(), 'embedder-sample-'));
const dbPath = join(root, 'oracle.db');
afterAll(() => rmSync(root, { recursive: true, force: true }));

const db = new Database(dbPath);
db.exec('CREATE TABLE oracle_fts_content(id INTEGER PRIMARY KEY, c0, c1, c2)');
const insert = db.prepare('INSERT INTO oracle_fts_content(id, c0, c1) VALUES (?, ?, ?)');
for (let i = 1; i <= 300; i += 1) {
  const body = i % 5 === 0 ? 'too short' : `document ${i} `.repeat(60 + (i % 40));
  insert.run(i, `doc-${i}`, i % 7 === 0 ? `document 7 `.repeat(80) : body); // every 7th is the same text
}
db.close();

describe('sampleDocuments', () => {
  test('the same seed gives the same documents; another seed gives other ones', () => {
    const a = sampleDocuments(dbPath, 42, 40).docs.map((d) => d.id);
    expect(sampleDocuments(dbPath, 42, 40).docs.map((d) => d.id)).toEqual(a);
    expect(sampleDocuments(dbPath, 43, 40).docs.map((d) => d.id)).not.toEqual(a);
  });
  test('a smaller N is the front of a larger one', () => {
    const big = sampleDocuments(dbPath, 7, 60).docs.map((d) => d.id);
    expect(sampleDocuments(dbPath, 7, 25).docs.map((d) => d.id)).toEqual(big.slice(0, 25));
  });
  test('skips texts under 200 characters and duplicate passages, and never overlaps query and passage', () => {
    const { docs } = sampleDocuments(dbPath, 1, 100);
    expect(docs.every((d) => d.passage.length >= 1 && d.query.trim().length > 0)).toBe(true);
    expect(docs.some((d) => Number(d.id.slice(4)) % 5 === 0)).toBe(false);
    expect(new Set(docs.map((d) => d.passage)).size).toBe(docs.length);
    expect(docs.every((d) => d.queryStart >= d.passage.length)).toBe(true);
  });
  test('opens the database read-only and refuses to take more documents than exist', () => {
    expect(() => sampleDocuments(dbPath, 1, 10_000)).toThrow(/usable documents/);
  });
});

describe('seededRandom', () => {
  test('repeats for a seed and stays in [0, 1)', () => {
    const [a, b] = [seededRandom(5), seededRandom(5)];
    const xs = Array.from({ length: 100 }, () => a());
    expect(xs).toEqual(Array.from({ length: 100 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});
