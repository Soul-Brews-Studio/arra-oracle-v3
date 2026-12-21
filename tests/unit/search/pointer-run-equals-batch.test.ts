/** B4: the run-wide pointer update leaves exactly the rows the per-slice batch (pointer-batch.ts) leaves: same ids, same order. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '@/db/index.ts';
import type { PointerInput } from '@/search/pointer-index.ts';
import { replaceDocumentPointersBatch } from '@/search/pointer-batch.ts';
import { replacePointersForRun } from '@/search/pointer-run.ts';

const fresh = () => createDatabase(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ptr-run-')), 'oracle.db')).sqlite;
const rows = (s: ReturnType<typeof fresh>) => s.query('SELECT id, kind, key, doc_ids FROM oracle_pointer_index ORDER BY id').all();
const doc = (i: number, generation: number): PointerInput => ({
  documentId: `d${String(i).padStart(4, '0')}`, tenantId: 'default', timestamp: Date.UTC(2026, i % 12, 1 + (i % 28)),
  concepts: [['arra', 'hub', 'ane', 'vault'][(i + generation) % 4], `g${generation}-${i % 9}`],
  content: `Note ${i} about VectorStoreAdapter and src/indexer/storage.ts, issue #${3100 + (i % 20)}, topic ${(i * generation) % 6}`,
});

test('a first import, then a re-read of every other document with changed content, gives the same rows as the 250-slice batch', async () => {
  const first = Array.from({ length: 700 }, (_, i) => doc(i, 1));
  const second = Array.from({ length: 700 }, (_, i) => i).filter((i) => i % 2 === 0).map((i) => doc(i, 2));
  const replaced = second.map((d) => d.documentId);

  const old = fresh();
  for (let i = 0; i < first.length; i += 250) replaceDocumentPointersBatch(old, 'default', first.slice(i, i + 250));
  for (let i = 0; i < second.length; i += 250) replaceDocumentPointersBatch(old, 'default', second.slice(i, i + 250), replaced.slice(i, i + 250));

  const run = fresh();
  await replacePointersForRun(run, 'default', first);
  await replacePointersForRun(run, 'default', second, replaced);

  expect(rows(run)).toEqual(rows(old));
  expect(rows(run).length).toBeGreaterThan(20);
}, 60_000);
