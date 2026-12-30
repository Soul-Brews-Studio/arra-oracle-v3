// #3388: vault-source vectors carry tenant_id, like the sqlite source, so an orphan (document row gone) is still someone's.
import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildLearningMarkdown } from '@/learn/markdown.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { loadVaultVectorDocuments } from '@/routes/vector/indexer-source.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vault-tenant-stamp-'));
afterAll(() => fs.rmSync(tmp, { recursive: true }));
const dir = path.join(tmp, 'ψ', 'memory', 'learnings');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, '2026-06-01_stamp.md'), buildLearningMarkdown({
  id: 'learning_2026-06-01_stamp-1', pattern: 'a vault vector says whose it is', title: 'Stamp',
  concepts: ['vault'], createdAt: new Date('2026-06-01T02:03:04.000Z'),
}));
const dbPath = path.join(tmp, 'none.db');

// A named space indexes only the vault docs it has rows for (vault-owner-filter.ts), so give cedar the rows.
function cedarOwnsTheDocs(): string {
  const owned = path.join(tmp, 'cedar.db');
  const db = new Database(owned);
  db.run('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT)');
  for (const doc of loadVaultVectorDocuments(tmp, dbPath).docs) {
    db.prepare('INSERT OR IGNORE INTO oracle_documents (id, tenant_id) VALUES (?, ?)').run(doc.id.replace(/__chunk_\d+$/, ''), 'cedar');
  }
  db.close();
  return owned;
}

test('a named space run stamps its id', () => {
  const owned = cedarOwnsTheDocs();
  const docs = runWithTenant('cedar', () => loadVaultVectorDocuments(tmp, owned).docs);
  expect(docs.length).toBeGreaterThan(0);
  for (const doc of docs) expect(doc.metadata.tenant_id).toBe('cedar');
});

test('no header stamps default', () => {
  const docs = loadVaultVectorDocuments(tmp, dbPath).docs;
  for (const doc of docs) expect(doc.metadata.tenant_id).toBe('default');
});

test('a database that is there and cannot be opened builds nothing while a space is private: whose the files are is not known', () => {
  const saved = process.env.ORACLE_PRIVATE_SPACES;
  try {
    process.env.ORACLE_PRIVATE_SPACES = 'relic';
    expect(() => loadVaultVectorDocuments(tmp, dir)).toThrow(); // a folder is no database
    expect(loadVaultVectorDocuments(tmp, dbPath).docs.length).toBeGreaterThan(0); // none there yet: nobody has a note
  } finally { if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved; }
});
