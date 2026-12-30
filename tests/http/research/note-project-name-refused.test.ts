// POST /api/research/note: `project` and `repo` become the learning's project, so one that is not a project name is 400
// and no learning is written. A plain value is stored as before.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { Elysia } from 'elysia';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-research-project-');
const repoRoot = path.join(root, 'repo');
fs.mkdirSync(path.join(repoRoot, 'ψ/memory/learnings'), { recursive: true });
fs.mkdirSync(path.join(root, 'home'));
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.ORACLE_REPO_ROOT = repoRoot;

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: researchRoutes } = await import('@/routes/research/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const handler = createTenantFetch((request) => new Elysia().use(researchRoutes).handle(request));

async function note(body: Record<string, unknown>) {
  const res = await handler(new Request('http://local/api/research/note', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'A research note', ...body }),
  }));
  return { status: res.status, body: await res.json() as any };
}
const rows = () => (dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM oracle_documents').get() as { n: number }).n;
const state = () => ({ rows: rows(), files: fs.readdirSync(path.join(repoRoot, 'ψ/memory/learnings')).sort(), around: fs.readdirSync(root).sort() });

const UNSAFE = ['../..', 'github.com/../..', 'own\\er/repo', 'owner/re\u0000po', 'a//b', `owner/${'r'.repeat(300)}`];

test.each(UNSAFE)('a project that is not a project name (case %#) is 400 and no learning is written', async (project) => {
  const before = state();
  const res = await note({ project });
  expect(res.status).toBe(400);
  expect(res.body.error).toContain('Invalid project');
  expect(state()).toEqual(before);
});

test.each(UNSAFE)('a repo that is not a project name (case %#) is 400 and no learning is written', async (repo) => {
  const before = state();
  const res = await note({ repo });
  expect(res.status).toBe(400);
  expect(state()).toEqual(before);
});

test('a plain repo is the stored project', async () => {
  const res = await note({ repo: 'github.com/Owner/Repo' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect((dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(res.body.id) as { project: string }).project).toBe('github.com/owner/repo');
});
