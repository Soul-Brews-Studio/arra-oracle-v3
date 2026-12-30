import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// #3374: trace_log.created_by is written by host.traces only; no POST /api/traces body field reaches it.
const savedDataDir = process.env.ORACLE_DATA_DIR;
const savedDbPath = process.env.ORACLE_DB_PATH;
const root = join(tmpdir(), `arra-trace-sign-${Date.now()}-${Math.random().toString(16).slice(2)}`);
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: tracesApi } = await import('@/routes/traces/routes.gen.ts');
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = savedDataDir;
  if (savedDbPath === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = savedDbPath;
  rmSync(root, { recursive: true, force: true });
});

test('a POST /api/traces body with createdBy / created_by "plugin:relic" stores NULL', async () => {
  const res = await tracesApi.handle(new Request('http://local/api/traces', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'forged', queryType: 'session', sessionId: 'forged-1', createdBy: 'plugin:relic', created_by: 'plugin:relic' }),
  }));
  expect(res.status).toBe(201);
  const row = dbMod.sqlite.query("SELECT created_by, query_type FROM trace_log WHERE session_id = 'forged-1'").get();
  expect(row).toEqual({ created_by: null, query_type: 'session' });
});
