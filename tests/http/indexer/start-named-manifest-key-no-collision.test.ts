/** A named space's manifest key cannot equal another model's key, even one containing '@' (#3383). */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runStart, seedDoc, tenantIndexerDb } from './start-kit.ts';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const isolatedDataDir = mkdtempSync(join(tmpdir(), 'indexer-key-collide-'));
process.env.ORACLE_DATA_DIR = isolatedDataDir;
afterAll(() => {
  rmSync(isolatedDataDir, { recursive: true, force: true });
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedDataDir;
});

const preset = { collection: 'test', model: 'nomic-embed-text' };
const models = { 'nomic@cedar': preset, nomic: preset };

test("default model 'nomic@cedar' and model 'nomic' run as tenant cedar keep separate manifest keys", async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'd1', 'default', 'Default doc', 1);
  seedDoc(sqlite, 'c1', 'cedar', 'Cedar doc', 2);
  await runStart(sqlite, { models, model: 'nomic@cedar' });
  await runStart(sqlite, { models, model: 'nomic', tenant: 'cedar' });
  const rows = sqlite.prepare('SELECT model_key, id FROM vector_index_manifest ORDER BY id').all() as Array<{ model_key: string; id: string }>;
  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((r) => r.model_key)).size).toBe(2);
  sqlite.close();
});
