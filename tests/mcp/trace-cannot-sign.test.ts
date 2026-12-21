import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// #3374: no oracle_trace argument reaches trace_log.created_by.
const savedDataDir = process.env.ORACLE_DATA_DIR;
const savedDbPath = process.env.ORACLE_DB_PATH;
const root = join(tmpdir(), `arra-mcp-trace-sign-${Date.now()}-${Math.random().toString(16).slice(2)}`);
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { handleTrace } = await import('@/tools/trace.ts');
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = savedDataDir;
  if (savedDbPath === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = savedDbPath;
  rmSync(root, { recursive: true, force: true });
});

test('oracle_trace with createdBy "plugin:relic" stores NULL', async () => {
  const res = await handleTrace({ query: 'forged via mcp', queryType: 'session', sessionId: 'forged-mcp', createdBy: 'plugin:relic', created_by: 'plugin:relic' } as never);
  expect(res.isError).toBeUndefined();
  expect(dbMod.sqlite.query("SELECT created_by FROM trace_log WHERE session_id = 'forged-mcp'").get()).toEqual({ created_by: null });
});
