// A document found by id under the active tenant is that tenant's, whatever its project: a book in the `library` space keeps
// project github.com/<org>/<repo>, and GET /api/read (the tool host.documents.get uses) refused it, so every Library chapter
// opened empty (M6, 22 Dec 2026). A read by PATH still checks the project, and another tenant's id is still not found.
import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Elysia } from 'elysia';

const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, repo: process.env.ORACLE_REPO_ROOT, ghq: process.env.GHQ_ROOT };
const root = mkdtempSync(path.join(tmpdir(), 'arra-read-own-'));
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.ORACLE_REPO_ROOT = path.join(root, 'repo');
process.env.GHQ_ROOT = path.join(root, 'ghq');
mkdirSync(process.env.ORACLE_REPO_ROOT, { recursive: true });
mkdirSync(process.env.ORACLE_DATA_DIR, { recursive: true });

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { createTenantFetch, TENANT_HEADER } = await import('@/middleware/tenant.ts');
const { default: readRoute } = await import('@/routes/files/read.ts');
const app = new Elysia().use(readRoute);

function seed(id: string, tenantId: string, project: string, content: string) {
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId, type: 'book', sourceFile: `plugin/library/${id}`, project, concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1,
  }).run();
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, content, '');
}
seed('plugin_library_demo#1', 'library', 'github.com/laris-co/demo-oracle', 'a passage of the demo book');
seed('plugin_other#1', 'other', 'github.com/other/thing', 'another space');

const read = (tenant: string, id: string) => createTenantFetch((req) => app.handle(req))(
  new Request(`http://local/api/read?${new URLSearchParams({ id })}`, { headers: { [TENANT_HEADER]: tenant } }));

afterAll(() => {
  dbMod.closeDb();
  for (const [k, v] of [['ORACLE_DATA_DIR', saved.data], ['ORACLE_DB_PATH', saved.db], ['ORACLE_REPO_ROOT', saved.repo], ['GHQ_ROOT', saved.ghq]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  rmSync(root, { recursive: true, force: true });
});

test('the library space reads its own book passage although the project names another org', async () => {
  const res = await read('library', 'plugin_library_demo#1');
  const body = await res.json() as Record<string, any>;
  expect(res.status).toBe(200);
  expect((body.data ?? body).content).toBe('a passage of the demo book');
});

test("another tenant's id is still not found", async () => {
  const res = await read('library', 'plugin_other#1');
  const body = await res.json() as Record<string, any>;
  expect(JSON.stringify(body)).toContain('Document not found');
});
