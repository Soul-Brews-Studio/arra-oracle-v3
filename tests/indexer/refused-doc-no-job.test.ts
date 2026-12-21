/** A document the takeover guard refuses is not written, so it must not queue a vector job or supersede rows (review of #3266). */
import { expect, test } from 'bun:test';
import { storeDocuments } from '@/indexer/storage.ts';
import { createDatabase } from '@/db/create.ts';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const doc = (sourceFile: string, project: string) => ({
  id: 'learning_same-id_0', type: 'learning', source_file: sourceFile, content: `note from ${project}`,
  concepts: [], created_at: 1, updated_at: 1, project,
});

test('storeDocuments reports the id it refused, and keeps the first owner\'s row', async () => {
  const { sqlite, db } = createDatabase(join(mkdtempSync(join(tmpdir(), 'refused-')), 'oracle.db'));
  const first = await storeDocuments(sqlite, db, null, null, [doc('github.com/a/one/ψ/memory/learnings/x.md', 'github.com/a/one') as never]);
  expect(first.size).toBe(0);
  const second = await storeDocuments(sqlite, db, null, null, [doc('github.com/b/two/ψ/memory/learnings/x.md', 'github.com/b/two') as never]);
  expect([...second]).toEqual(['learning_same-id_0']);
  const row = sqlite.prepare('SELECT source_file FROM oracle_documents WHERE id = ?').get('learning_same-id_0') as { source_file: string };
  expect(row.source_file).toBe('github.com/a/one/ψ/memory/learnings/x.md');
});
