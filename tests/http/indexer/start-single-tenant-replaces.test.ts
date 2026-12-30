/** With no other space the first run still replaces the collection, as before (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runStart, seedDoc, tenantIndexerDb, vec } from './start-kit.ts';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const isolatedDataDir = mkdtempSync(join(tmpdir(), 'indexer-spaces-'));
process.env.ORACLE_DATA_DIR = isolatedDataDir;
afterAll(() => {
  rmSync(isolatedDataDir, { recursive: true, force: true });
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedDataDir;
});

function seeded() {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'd1', 'default', 'Alpha Project notes', 3);
  seedDoc(sqlite, 'a1', 'acme', 'Beta Project notes', 2);
  seedDoc(sqlite, 'r1', 'relic', 'Gamma Project notes', 1);
  return sqlite;
}

test('only the default space: a fresh manifest replaces the collection', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'd1', 'default', 'Alpha Project notes', 3);
  const stores = { main: [vec('junk', 'default')], entities: [] };
  const { error } = await runStart(sqlite, { stores, withoutDelete: true });
  expect(error).toBeNull();
  expect(stores.main.map((d) => d.id)).toEqual(['d1']);
  sqlite.close();
});
