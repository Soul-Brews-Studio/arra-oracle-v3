/** A named-space run never prunes: the manifest is keyed by model only, so it must not drop rows of the default space (#3374). */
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

test('X-Oracle-Tenant: acme leaves a stale default manifest row and its vector alone', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'a1', 'acme', 'Beta Project notes', 2);
  sqlite.prepare("INSERT INTO vector_index_manifest VALUES (?, ?, 'x', 'nomic', 'h', 1, 1)").run('nomic:gone', 'gone');
  const stores = { main: [vec('gone', 'default')], entities: [] };
  await runStart(sqlite, { stores, tenant: 'acme' });
  expect(sqlite.prepare("SELECT chunk_id FROM vector_index_manifest WHERE chunk_id = 'gone'").all()).toHaveLength(1);
  expect(stores.main.map((d) => d.id)).toContain('gone');
  sqlite.close();
});
