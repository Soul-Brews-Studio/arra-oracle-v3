/** Manifest rows a #3383-era named run left (key `<model>#tenant:<space>`, vectors in tenants/<id>/) must not stop the re-embed into the shared store (#3388). */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runStart, seedDoc, tenantIndexerDb } from './start-kit.ts';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const isolatedDataDir = mkdtempSync(join(tmpdir(), 'indexer-named-reembed-'));
process.env.ORACLE_DATA_DIR = isolatedDataDir;
afterAll(() => {
  rmSync(isolatedDataDir, { recursive: true, force: true });
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedDataDir;
});

test('a named run over rows keyed nomic#tenant:acme embeds the docs into the shared store once', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'a1', 'acme', 'Beta Project notes', 2);
  await runStart(sqlite, { tenant: 'acme' });
  // Make the manifest look like the one alpha.829 left: same hashes, the #3383 key.
  sqlite.prepare("UPDATE vector_index_manifest SET model_key = 'nomic#tenant:acme', id = 'nomic#tenant:acme:' || chunk_id").run();
  const again = await runStart(sqlite, { tenant: 'acme' });
  expect(again.stores.main.length).toBeGreaterThan(0);
  expect(again.error).toBeNull();
  sqlite.close();
});
