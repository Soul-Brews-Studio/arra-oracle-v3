/** POST /api/learn indexes the note's body, not its frontmatter: search and the wisdom card showed `--- title: ...` (2026-12-20). */
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-learn-body-${Date.now()}-${Math.random().toString(16).slice(2)}`);
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { FTS_CONTENT_BY_ID } = await import('@/search/fts-lookup.ts');

afterAll(() => {
  process.env.ORACLE_DATA_DIR = saved.dir; process.env.ORACLE_DB_PATH = saved.db;
  rmSync(root, { recursive: true, force: true });
});

test('the indexed content starts with the note, not with ---', async () => {
  const app = new Elysia().use(learnRoutes);
  const res = await app.handle(new Request('http://local/api/learn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pattern: 'PhoneBooth space: the memory lives here', concepts: ['space'] }) }));
  expect(res.status).toBe(200);
  const { id } = await res.json() as { id: string };
  const row = dbMod.sqlite.prepare(FTS_CONTENT_BY_ID).get(id) as { content: string } | null;
  expect(row?.content.startsWith('---')).toBe(false);
  expect(row?.content).toContain('PhoneBooth space: the memory lives here');
  expect(row?.content).not.toContain('source: Oracle Learn');
});
