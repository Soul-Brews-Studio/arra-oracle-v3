/** A second named-space run over unchanged docs embeds nothing (#3383 guard). */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runStart, seedDoc, tenantIndexerDb } from './start-kit.ts';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const isolatedDataDir = mkdtempSync(join(tmpdir(), 'indexer-named-twice-'));
process.env.ORACLE_DATA_DIR = isolatedDataDir;
afterAll(() => {
  rmSync(isolatedDataDir, { recursive: true, force: true });
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedDataDir;
});

test('second acme run with unchanged docs adds no vectors', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'a1', 'acme', 'Beta Project notes', 2);
  const first = await runStart(sqlite, { tenant: 'acme' });
  expect(first.stores.main.length).toBeGreaterThan(0);
  const second = await runStart(sqlite, { tenant: 'acme' });
  expect(second.stores.main).toHaveLength(0);
  expect(second.error).toBeNull();
  sqlite.close();
});
