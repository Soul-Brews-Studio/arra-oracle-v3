// The search total, counted up to FTS_COUNT_CAP (src/search/fts-count.ts). "mawjs-oracle" matched 407,911 documents
// and the uncapped COUNT over a JOIN on f.id held the server for 32-38 s; the capped count stops at cap + 1 rows.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { countFtsMatches, FTS_COUNT_CAP } from '@/search/fts-count.ts';

function corpus(n: number) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, type TEXT, project TEXT, tenant_id TEXT);
           CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='porter unicode61');`);
  const doc = db.prepare('INSERT INTO oracle_documents (id, type, project, tenant_id) VALUES (?, ?, ?, ?)');
  const fts = db.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (let i = 0; i < n; i++) {
      const id = `doc-${i}`;
      doc.run(id, i % 2 ? 'learning' : 'retro', i % 3 ? 'arra' : 'maw', i % 5 ? null : 'other');
      fts.run(id, i < 3 ? 'mawjs oracle notes' : `oracle note ${i}`, '[]');
    }
  })();
  return db;
}

// the count the handler used before: every match, joined on f.id
const uncapped = (db: Database, q: string, filter: string, params: unknown[]) =>
  (db.prepare(`SELECT COUNT(*) AS n FROM oracle_fts f JOIN oracle_documents d ON f.id = d.id WHERE oracle_fts MATCH ? AND ${filter}`)
    .get(q, ...(params as any[])) as { n: number }).n;

test('below the cap: the same number as the old JOIN count, with and without filters', () => {
  const db = corpus(500);
  const tenant = `COALESCE(d.tenant_id, 'default') = 'default'`;
  for (const [q, filter, params] of [
    ['"mawjs"', '1=1', []],
    ['"oracle"', tenant, []],
    ['"oracle"', `d.type = ? AND (d.project = ? OR d.project IS NULL) AND ${tenant}`, ['learning', 'arra']],
  ] as Array<[string, string, unknown[]]>) {
    expect(countFtsMatches(db, q, filter, params)).toEqual({ total: uncapped(db, q, filter, params), capped: false });
  }
});

test('above the cap: the total stops at the cap and says so', () => {
  const db = corpus(FTS_COUNT_CAP + 50);
  expect(countFtsMatches(db, '"oracle"', '1=1', [])).toEqual({ total: FTS_COUNT_CAP, capped: true });
  expect(countFtsMatches(db, '"mawjs"', '1=1', [])).toEqual({ total: 3, capped: false });
});

test('a failing MATCH goes through the caller\'s runner (the handler degrades it to 0)', () => {
  const db = corpus(10);
  const run = (stmt: any, args: unknown[]) => { try { return stmt.get(...args); } catch { return null; } };
  expect(countFtsMatches(db, 'AND OR (', '1=1', [], run)).toEqual({ total: 0, capped: false });
});
