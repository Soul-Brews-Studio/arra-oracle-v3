/** #3388: a document of several chunks has one row per chunk id and no base row; a vault run judges each chunk by its own row. */
import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keepOwnVaultDocs } from '@/routes/vector/vault-owner-filter.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vault-chunk-rows-'));
const dbPath = path.join(root, 'oracle.db');
afterAll(() => fs.rmSync(root, { recursive: true }));

const doc = (id: string) => ({ id, document: id, metadata: {} });
const chunks = Array.from({ length: 20 }, (_, i) => doc(`learning_long__chunk_${i}`));
const kept = (tenant: string, docs = chunks) => keepOwnVaultDocs(docs, dbPath, tenant).map((d) => d.id);

test('chunk rows owned by acme: the acme run keeps all 20 chunks, the default run keeps none', () => {
  const db = new Database(dbPath);
  db.exec('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL)');
  for (const c of chunks) db.prepare('INSERT INTO oracle_documents VALUES (?, ?)').run(c.id, 'acme');
  db.close();
  expect(kept('acme')).toHaveLength(20);
  expect(kept('default')).toEqual([]);
});

test('a chunk\'s own row wins over its base row; a chunk with neither row falls to its base, then to the default space', () => {
  const db = new Database(dbPath);
  db.prepare('INSERT INTO oracle_documents VALUES (?, ?)').run('learning_mixed', 'default');
  db.prepare('INSERT INTO oracle_documents VALUES (?, ?)').run('learning_mixed__chunk_1', 'acme');
  db.close();
  const mixed = ['learning_mixed__chunk_0', 'learning_mixed__chunk_1', 'learning_new__chunk_0'].map(doc);
  expect(kept('acme', mixed)).toEqual(['learning_mixed__chunk_1']);
  expect(kept('default', mixed)).toEqual(['learning_mixed__chunk_0', 'learning_new__chunk_0']);
});
