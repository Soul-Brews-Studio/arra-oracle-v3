// POST /api/research/note: `repo` and `project` are judged the way POST /api/learn judges a project and stored the same
// way: the value as sent, lowercased. A GitHub URL with a trailing slash and a local path are taken.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { Elysia } from 'elysia';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-research-forms-');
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
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: `A research note ${JSON.stringify(body)}`, ...body }),
  }));
  return { status: res.status, body: await res.json() as any };
}
const projectOf = (id: string) => (dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(id) as { project: string | null }).project;

test.each([{ repo: 'https://github.com/A/B/' }, { repo: '/Users/n/Code/github.com/A/B' }, { project: '/home/n/ghq/github.com/A/B/' }, { repo: 'A/B' }, { project: 'github.com/A/B' }, { repo: 'my-project' }])(
  'a repo or project in a documented form (case %#) is 200 and stored as sent, lowercased', async (input) => {
    const res = await note(input);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(projectOf(res.body.id)).toBe(String(Object.values(input)[0]).toLowerCase());
  });

test('a project named beside a repo is the one stored', async () => {
  const res = await note({ repo: 'A/B', project: 'C/D' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(projectOf(res.body.id)).toBe('c/d');
});
