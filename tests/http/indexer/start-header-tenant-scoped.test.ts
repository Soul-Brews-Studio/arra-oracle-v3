/** A named-space run embeds that space only and leaves the others' vectors (#3374). */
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

test('X-Oracle-Tenant: acme embeds acme only; default and relic vectors stay', async () => {
  const sqlite = seeded();
  const stores = { main: [vec('d0', 'default'), vec('r1', 'relic')], entities: [] };
  const { body } = await runStart(sqlite, { stores, tenant: 'acme' });
  expect(body.tenantId).toBe('acme');
  expect(stores.main.map((d) => d.id).sort()).toEqual(['a1', 'd0', 'r1']);
  sqlite.close();
});
