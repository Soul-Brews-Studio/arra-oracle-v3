import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { rowCounts } from '@/cli/data/copy-db.ts';
import { dataDir, sandbox } from './fixture.ts';

test('a writer holding an open transaction does not leak uncommitted rows into the copy', () => {
  const { src, out } = sandbox('wal');
  dataDir(src);
  const writer = new Database(path.join(src, 'oracle.db'));
  writer.run('BEGIN IMMEDIATE');
  writer.run("INSERT INTO notes (body) VALUES ('uncommitted')");
  try {
    runExport({ outDir: out, from: src });
  } finally { writer.run('COMMIT'); writer.close(); }
  expect(rowCounts(path.join(out, 'oracle.db')).notes).toBe(3);
  expect(rowCounts(path.join(src, 'oracle.db')).notes).toBe(4);
});
