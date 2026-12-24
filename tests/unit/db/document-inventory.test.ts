import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { countDocumentInventory, countSpace } from '@/db/document-inventory.ts';

// The totals GET /api/stats and the dashboard summary show, counted by the worker (src/db/cached-inventory.ts).
function fixture(withFts = true): Database {
  const db = new Database(':memory:');
  db.run(`CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'default',
    type TEXT NOT NULL, indexed_at INTEGER, origin TEXT, superseded_by TEXT)`);
  if (withFts) db.run("CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='trigram')");
  const doc = db.query('INSERT INTO oracle_documents (id, tenant_id, type, indexed_at, origin, superseded_by) VALUES (?, ?, ?, ?, ?, ?)');
  doc.run('a1', 'default', 'learning', 100, null, null);
  doc.run('a2', 'default', 'learning', 300, 'hub:white', null);
  doc.run('a3', 'default', 'retro', 200, null, 'a1');
  doc.run('b1', 'other', 'learning', 900, null, null);
  if (withFts) for (const id of ['a1', 'a3', 'b1']) db.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `# ${id}`, '');
  return db;
}

test('a tenant: its own documents per type, newest index time, and FTS coverage', () => {
  expect(countDocumentInventory(fixture(), 'default')).toEqual({
    total: 3, byType: { learning: 2, retro: 1 }, lastIndexed: 300, ftsIndexed: 2,
  });
});

test('no tenant: every document in the index', () => {
  expect(countDocumentInventory(fixture())).toEqual({
    total: 4, byType: { learning: 3, retro: 1 }, lastIndexed: 900, ftsIndexed: 3,
  });
});

test('an unreadable FTS table is reported, not thrown', () => {
  const inventory = countDocumentInventory(fixture(false), 'default');
  expect(inventory.total).toBe(3);
  expect(inventory.ftsIndexed).toBeNull();
  expect(inventory.ftsError).toContain('oracle_fts_content');
});

test('a space counts live documents only: self is everything not from a hub, of one tenant or of all', () => {
  const db = fixture();
  expect(countSpace(db, 'self', 'default')).toEqual({ total: 1, total_docs: 1, by_type: { learning: 1 } });
  expect(countSpace(db, 'hub:white', 'default')).toEqual({ total: 1, total_docs: 1, by_type: { learning: 1 } });
  expect(countSpace(db, 'hub:white', 'other')).toEqual({ total: 0, total_docs: 0, by_type: {} });
  expect(countSpace(db, 'self')).toEqual({ total: 2, total_docs: 2, by_type: { learning: 2 } });
  expect(countSpace(db, 'hub:white')).toEqual({ total: 1, total_docs: 1, by_type: { learning: 1 } });
});
