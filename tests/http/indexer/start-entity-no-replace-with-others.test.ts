/** The entity collection is not replaced while another space holds documents (#3374). */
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

test('entity vectors of another space survive a no-header run', async () => {
  const sqlite = seeded();
  const stores = { main: [], entities: [vec('entity-of-acme', 'acme')] };
  await runStart(sqlite, { stores });
  expect(stores.entities.map((d) => d.id)).toContain('entity-of-acme');
  expect(stores.entities.length).toBeGreaterThan(1);
  sqlite.close();
});
