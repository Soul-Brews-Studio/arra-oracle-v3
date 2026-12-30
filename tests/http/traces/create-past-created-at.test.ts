import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// Imported history (relic5 sessions) keeps when it happened; a future or junk createdAt falls back to the write time.
const savedDataDir = process.env.ORACLE_DATA_DIR;
const savedDbPath = process.env.ORACLE_DB_PATH;
const root = join(tmpdir(), `arra-trace-created-at-${Date.now()}-${Math.random().toString(16).slice(2)}`);
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: tracesApi } = await import('@/routes/traces/routes.gen.ts');

async function create(body: Record<string, unknown>): Promise<{ createdAt: number; queryType: string }> {
  const res = await tracesApi.handle(new Request('http://local/api/traces', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  expect(res.status).toBe(201);
  const { trace_id } = await res.json() as { trace_id: string };
  return (await tracesApi.handle(new Request(`http://local/api/traces/${trace_id}`))).json();
}

afterAll(() => {
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = savedDataDir;
  if (savedDbPath === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = savedDbPath;
  rmSync(root, { recursive: true, force: true });
});

test('POST /api/traces keeps a past createdAt and ignores a future or non-integer one', async () => {
  const past = Date.parse('2026-08-20T11:15:54.540Z');
  const before = Date.now();
  const kept = await create({ query: 'imported session', queryType: 'session', createdAt: past });
  expect(kept.createdAt).toBe(past);
  expect(kept.queryType).toBe('session');
  for (const bad of [before + 86_400_000, 1.5, '2026-08-20', -1]) {
    const trace = await create({ query: `bad createdAt ${String(bad)}`, createdAt: bad });
    expect(trace.createdAt).toBeGreaterThanOrEqual(before);
  }
});
