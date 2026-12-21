/** A store that cannot delete in place is refused while other spaces hold documents (#3374). */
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

test('no deleteDocuments + other spaces: error status, nothing written, nothing erased', async () => {
  const sqlite = seeded();
  const stores = { main: [vec('a1', 'acme')], entities: [vec('e', 'acme')] };
  const { error } = await runStart(sqlite, { stores, withoutDelete: true });
  expect(error).toBe("this vector store cannot update in place; a run scoped to default would erase other spaces' vectors");
  expect(stores.main.map((d) => d.id)).toEqual(['a1']);
  expect(stores.entities.map((d) => d.id)).toEqual(['e']);
  sqlite.close();
});
