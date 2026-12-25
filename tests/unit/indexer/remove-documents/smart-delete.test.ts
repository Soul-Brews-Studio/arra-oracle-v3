// #3456: a note whose file is gone leaves no row behind after the next reindex.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { OracleIndexer } from '@/indexer/index.ts';
import { createIndexerConfig } from '@/indexer/runner.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { EVERY_TABLE, newDbPath, open, seedNote, tablesHolding } from './_kit.ts';

test('the indexer removes a stale note with all its rows and keeps the others', async () => {
  const root = tempDir('arra-remove-root-');
  const dir = path.join(root, 'ψ/memory/learnings');
  fs.mkdirSync(dir, { recursive: true });
  for (const n of ['one', 'two', 'three']) fs.writeFileSync(path.join(dir, `${n}.md`), `# ${n}\n\nA made-up note about ${n} boats on a river.\n`);
  const dbPath = newDbPath();
  const run = async () => { const ix = new OracleIndexer({ ...createIndexerConfig(root), dbPath }); try { await ix.index({ backup: false }); } finally { await ix.close(); } };
  await run();
  let conn = open(dbPath);
  seedNote(conn.sqlite, 'stale-note', 'default', { sourceFile: 'ψ/memory/learnings/gone.md' });
  seedNote(conn.sqlite, 'other-space-note', 'cedar', { sourceFile: 'ψ/memory/learnings/gone.md' });
  conn.storage.close();

  await run();

  conn = open(dbPath);
  expect(tablesHolding(conn.sqlite, 'stale-note')).toEqual([]);
  expect(tablesHolding(conn.sqlite, 'other-space-note')).toEqual(EVERY_TABLE);
  expect(conn.sqlite.query("SELECT COUNT(DISTINCT source_file) AS n FROM oracle_documents WHERE tenant_id = 'default'").get()).toEqual({ n: 3 });
  conn.storage.close();
});
