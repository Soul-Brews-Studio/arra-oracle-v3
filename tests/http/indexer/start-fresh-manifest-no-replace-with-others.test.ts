/** A fresh manifest does not replace the collection while another space holds documents (#3374). */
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

test('empty manifest + other spaces: the collection is not dropped', async () => {
  const sqlite = seeded();
  const stores = { main: [vec('a1', 'acme'), vec('r1', 'relic')], entities: [] };
  await runStart(sqlite, { stores });
  expect(stores.main.map((d) => d.id).sort()).toEqual(['a1', 'd1', 'r1']);
  // untouched: not dropped, not re-embedded under this run
  expect(stores.main.find((d) => d.id === 'a1')!.document).toBe('old a1');
  expect(stores.main.find((d) => d.id === 'r1')!.document).toBe('old r1');
  sqlite.close();
});
