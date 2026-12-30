// GET /api/learn/:id gives the note's title and content, as the list does: the Edit panel on /memory reads them, and
// without them it opened on an undefined title and the page crashed (21 Dec 2026).
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-learn-get-${Date.now()}-${Math.random().toString(16).slice(2)}`);
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const app = new Elysia().use(learnRoutes);

async function call(method: string, path: string, body?: unknown) {
  const res = await app.handle(new Request(`http://local${path}`, body === undefined ? { method } : {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json() as Record<string, any> };
}

afterAll(() => {
  if (saved.dir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dir;
  if (saved.db === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.db;
  rmSync(root, { recursive: true, force: true });
});

test('one note by id carries title and content', async () => {
  const made = await call('POST', '/api/learn', { pattern: '# Sea at dusk\n\nA quiet note about the tide.', concepts: ['sea'] });
  expect(made.status).toBeLessThan(300);
  const id = (made.json.data ?? made.json).id as string;
  const got = await call('GET', `/api/learn/${encodeURIComponent(id)}`);
  const note = got.json.data ?? got.json;
  expect(got.status).toBe(200);
  const listed = ((await call('GET', '/api/learn?limit=10')).json.items as Array<Record<string, any>>).find((i) => i.id === id)!;
  expect(typeof note.title).toBe('string');
  expect(note.title).toContain('Sea at dusk');
  expect(note.title).toBe(listed.title);
  expect(note.content).toBe(listed.content);
  expect(note.concepts).toContain('sea');
});
