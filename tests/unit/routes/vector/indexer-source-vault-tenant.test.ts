// #3388: vault-source vectors carry tenant_id, like the sqlite source, so an orphan (document row gone) is still someone's.
import { afterAll, expect, test } from 'bun:test';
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

test('a named space run stamps its id', () => {
  const docs = runWithTenant('cedar', () => loadVaultVectorDocuments(tmp, dbPath).docs);
  expect(docs.length).toBeGreaterThan(0);
  for (const doc of docs) expect(doc.metadata.tenant_id).toBe('cedar');
});

test('no header stamps default', () => {
  const docs = loadVaultVectorDocuments(tmp, dbPath).docs;
  for (const doc of docs) expect(doc.metadata.tenant_id).toBe('default');
});
