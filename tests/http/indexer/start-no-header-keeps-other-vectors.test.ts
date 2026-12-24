/** A no-header run keeps other spaces' vectors in the shared collection, on an incremental run (#3374). */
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

test('no header, manifest in place: another space\'s vectors survive and a stale default id goes', async () => {
  const sqlite = seeded();
  const ins = sqlite.prepare("INSERT INTO vector_index_manifest VALUES (?, ?, 'x', 'nomic', 'h', 1, 1)");
  ins.run('nomic:a1', 'a1'); ins.run('nomic:r1', 'r1');
  const stores = { main: [vec('a1', 'acme'), vec('r1', 'relic')], entities: [] };
  await runStart(sqlite, { stores });
  expect(stores.main.map((d) => d.id).sort()).toEqual(['a1', 'd1', 'r1']);
  expect(sqlite.prepare("SELECT chunk_id FROM vector_index_manifest WHERE chunk_id IN ('a1','r1')").all()).toHaveLength(2);
  // untouched: not dropped, not re-embedded under this run
  expect(stores.main.find((d) => d.id === 'a1')!.document).toBe('old a1');
  expect(stores.main.find((d) => d.id === 'r1')!.document).toBe('old r1');
  sqlite.close();
});
