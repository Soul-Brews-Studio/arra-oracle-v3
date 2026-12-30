/** The store factory still runs under the REQUEST's tenant context, not under 'default' (#3374). */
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

test('the factory sees no tenant, with or without a header, so the vector path stays the base path', async () => {
  const sqlite = seeded();
  const factoryTenants: Array<string | undefined> = [];
  await runStart(sqlite, { factoryTenants });
  expect(factoryTenants.length).toBe(2);
  expect(factoryTenants.every((tenant) => tenant === undefined)).toBe(true);
  const named: Array<string | undefined> = [];
  await runStart(seeded(), { factoryTenants: named, tenant: 'acme' });
  expect(named.length).toBe(2);
  expect(named.every((tenant) => tenant === undefined)).toBe(true); // a named run writes the shared store, not tenants/<id>/ (#3388)
  sqlite.close();
});
