import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { countFilesByType } from '@/db/document-inventory.ts';

// A type's document count is chunks. The Summary cards show files too: one retro of three chunks is one retro.
test('counts each file once per type, per tenant', () => {
  const db = new Database(':memory:');
  db.run('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, type TEXT, source_file TEXT, tenant_id TEXT)');
  const add = db.prepare('INSERT INTO oracle_documents VALUES (?, ?, ?, ?)');
  for (const [id, type, file, tenant] of [
    ['a1', 'retro', 'r.md', 'default'], ['a2', 'retro', 'r.md', 'default'], ['a3', 'retro', 'r.md', 'default'],
    ['b1', 'learning', 'l1.md', 'default'], ['b2', 'learning', 'l2.md', 'default'], ['c1', 'learning', 'x.md', 'other'],
  ]) add.run(id, type, file, tenant);
  expect(countFilesByType(db, 'default')).toEqual({ learning: 2, retro: 1 });
  expect(countFilesByType(db)).toEqual({ learning: 3, retro: 1 });
});
