// A term in too many documents leaves the OR clause when a rarer term is there (src/search/common-terms.ts).
// "mawjs-oracle" was `"mawjs oracle" OR "mawjs" OR "oracle"`: 407,911 matches to rank, 12-55 s on the server thread.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';
import { commonTerms } from '@/search/common-terms.ts';

test('a common term leaves the OR clause; the phrase keeps it', () => {
  const isCommon = (t: string) => t === 'oracle';
  expect(buildFtsMatchQuery('mawjs-oracle')).toBe('"mawjs oracle" OR "mawjs" OR "oracle"');
  expect(buildFtsMatchQuery('mawjs-oracle', { isCommon })).toBe('"mawjs oracle" OR "mawjs"');
  expect(buildFtsMatchQuery('oracle brain', { isCommon })).toBe('"brain"');
});

test('only common terms: the query stays as it was, nothing is dropped', () => {
  const all = () => true;
  expect(buildFtsMatchQuery('oracle', { isCommon: all })).toBe('"oracle"');
  expect(buildFtsMatchQuery('oracle memory', { isCommon: all })).toBe('"oracle" OR "memory"');
});

test('commonTerms counts each term in the index, up to its limit, and remembers the answer', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='porter unicode61')`);
  const add = db.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)');
  db.transaction(() => { for (let i = 0; i < 120; i++) add.run(`d${i}`, i < 2 ? 'mawjs oracle' : `oracle note ${i}`, '[]'); })();
  const isCommon = commonTerms(db, 100);
  expect(isCommon('oracle')).toBe(true);
  expect(isCommon('mawjs')).toBe(false);
  expect(buildFtsMatchQuery('mawjs-oracle', { isCommon })).toBe('"mawjs oracle" OR "mawjs"');
  db.exec('DELETE FROM oracle_fts');
  expect(isCommon('oracle')).toBe(true);   // cached for 10 minutes
});

test('no FTS table: every term counts as rare and the query is unchanged', () => {
  const isCommon = commonTerms(new Database(':memory:'), 100);
  expect(isCommon('oracle')).toBe(false);
  expect(buildFtsMatchQuery('mawjs-oracle', { isCommon })).toBe('"mawjs oracle" OR "mawjs" OR "oracle"');
});
