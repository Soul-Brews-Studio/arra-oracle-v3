// A 0 ms search keeps durationMs 0 on the trace input and on the stored trace, not null.
import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { searchResultsToTrace } from '@/trace/from-search.ts';

const root = join(tmpdir(), `arra-from-search-duration-${Date.now()}-${Math.random().toString(16).slice(2)}`);
mkdirSync(root, { recursive: true });
const saved = { dataDir: process.env.ORACLE_DATA_DIR, dbPath: process.env.ORACLE_DB_PATH };
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { saveSearchTrace } = await import('@/trace/from-search.ts');
const { getTrace } = await import('@/trace/handler.ts');

afterAll(() => {
  dbMod.closeDb();
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.dataDir], ['ORACLE_DB_PATH', saved.dbPath]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(root, { recursive: true, force: true });
});

test('durationMs 0 survives the mapping and the store', () => {
  expect(searchResultsToTrace('q', [{ id: 'a' }], { durationMs: 0 }).durationMs).toBe(0);
  const { traceId } = saveSearchTrace('q', [{ id: 'a' }], { durationMs: 0 });
  expect(getTrace(traceId)?.durationMs).toBe(0);
});
