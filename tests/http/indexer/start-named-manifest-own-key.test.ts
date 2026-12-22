/** A named-space run writes its manifest rows under `<model>@<space>`, never under the plain model key (#3383). */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runStart, seedDoc, tenantIndexerDb } from './start-kit.ts';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const isolatedDataDir = mkdtempSync(join(tmpdir(), 'indexer-named-key-'));
process.env.ORACLE_DATA_DIR = isolatedDataDir;
afterAll(() => {
  rmSync(isolatedDataDir, { recursive: true, force: true });
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedDataDir;
});

test('X-Oracle-Tenant: acme writes manifest rows keyed nomic#tenant:acme, none under nomic', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'a1', 'acme', 'Beta Project notes', 2);
  await runStart(sqlite, { tenant: 'acme' });
  const keys = (sqlite.prepare('SELECT DISTINCT model_key FROM vector_index_manifest').all() as Array<{ model_key: string }>).map((r) => r.model_key);
  expect(keys).toEqual(['nomic#tenant:acme']);
  sqlite.close();
});
