// GET /api/audit: the audit log for Studio's Audit page, one entry per request, newest first, paged by `next`.
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'arra-audit-http-'));
const saved = { db: process.env.ORACLE_DB_PATH, data: process.env.ORACLE_DATA_DIR };
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = join(tmp, 'oracle.db');
let cleanup = () => {};
afterAll(() => {
  cleanup();
  if (saved.db === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.db;
  if (saved.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.data;
  rmSync(tmp, { recursive: true, force: true });
});

test('entries newest first with verbs, tables and counts; who narrows; next pages back; bad params are ignored', async () => {
  const dbModule = await import('../../../src/db/index.ts');
  dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  cleanup = () => { dbModule.closeDb(); dbModule.resetDefaultDatabaseForTests(':memory:'); };
  const add = dbModule.sqlite.prepare('INSERT INTO audit_log (who, what, "when", request_id) VALUES (?, ?, ?, ?)');
  add.run('http', 'insert into "settings" ("key") values (?)', 1, 'a');
  add.run('mcp', 'update "menu_items" set "label" = ? where "id" = ?', 2, 'b');
  add.run('mcp', 'update "menu_items" set "label" = ? where "id" = ?', 3, 'b');
  add.run('http', 'insert into "search_log" ("query") values (?)', 4, 'c');
  const { default: routes } = await import('../../../src/routes/audit/routes.gen.ts');
  const app = new Elysia().use(routes);
  const get = async (q = '') => (await app.handle(new Request(`http://local/api/audit${q}`))).json() as Promise<any>;

  const all = await get();
  expect(all.entries.map((e: any) => [e.requestId, e.bookkeeping])).toEqual([['c', true], ['b', false], ['a', false]]);
  expect(all.entries[1].writes).toEqual([{ op: 'update', table: 'menu_items', rows: 2 }]);
  expect(all.next).toBeNull();
  expect((await get('?who=mcp')).entries.map((e: any) => e.requestId)).toEqual(['b']);
  const first = await get('?limit=1');
  expect(first.entries.map((e: any) => e.requestId)).toEqual(['c']);
  expect((await get(`?limit=2&before=${first.next}`)).entries.map((e: any) => e.requestId)).toEqual(['b', 'a']);
  expect((await get('?limit=abc&before=-4')).entries.length).toBe(3);
});
