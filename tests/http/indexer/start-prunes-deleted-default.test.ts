/** A no-header run still prunes a deleted default document's vector (#3374). */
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

test('a default document deleted from the db loses its vector and manifest row', async () => {
  const sqlite = seeded();
  const ins = sqlite.prepare("INSERT INTO vector_index_manifest VALUES (?, ?, 'x', 'nomic', 'h', 1, 1)");
  ins.run('nomic:gone', 'gone'); ins.run('nomic:a1', 'a1');
  const stores = { main: [vec('gone', 'default'), vec('a1', 'acme')], entities: [] };
  await runStart(sqlite, { stores });
  expect(stores.main.map((d) => d.id).sort()).toEqual(['a1', 'd1']);
  expect(sqlite.prepare("SELECT chunk_id FROM vector_index_manifest WHERE chunk_id = 'gone'").all()).toHaveLength(0);
  sqlite.close();
});
