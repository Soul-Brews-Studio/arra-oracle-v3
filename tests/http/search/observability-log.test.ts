// Retrieval observability (docs/memory-observability/SPEC.md): a tenant search (every MCP search carries
// X-Oracle-Tenant) writes a search_log row with every returned id, and a read writes a document_access 'read' row.
import { Elysia } from 'elysia';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-obs-log-'));
const tenant = 'obs-tenant';
const ids = ['obs-1', 'obs-2', 'obs-3'];
let sqlite: any;
let app: { handle: (r: Request) => Response | Promise<Response> };

beforeAll(async () => {
  process.env.ORACLE_REPO_ROOT = tempRoot;
  process.env.ORACLE_DATA_DIR = tempRoot;
  process.env.ORACLE_DB_PATH = path.join(tempRoot, 'oracle.db');
  const dbModule = await import('@/db/index.ts');
  dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  sqlite = dbModule.sqlite;
  const now = Date.now();
  for (const id of ids) {
    dbModule.db.insert(dbModule.oracleDocuments).values({
      id, tenantId: tenant, type: 'learning', sourceFile: `ψ/memory/learnings/${id}.md`, concepts: '[]',
      createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'obs-test',
    }).run();
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `stop the server by pid ${id}`, '');
  }
  const { default: search } = await import('@/routes/search/routes.gen.ts');
  const { default: files } = await import('@/routes/files/routes.gen.ts');
  app = new Elysia().use(search).use(files);
});
afterAll(async () => {
  (await import('@/db/index.ts')).resetDefaultDatabaseForTests(':memory:');
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

const asTenant = (route: string) => createTenantFetch((req) => app.handle(req))(
  new Request(`http://local${route}`, { headers: { [TENANT_HEADER]: tenant } }));
const count = (sql: string) => (sqlite.prepare(sql).get() as { n: number }).n;

test('a tenant search writes one search_log row holding every returned id', async () => {
  const before = count('SELECT COUNT(*) AS n FROM search_log');
  const res = await asTenant('/api/search?q=server&limit=10');
  expect(res.status).toBe(200);
  expect(count('SELECT COUNT(*) AS n FROM search_log')).toBe(before + 1);
  const row = sqlite.prepare('SELECT query, results FROM search_log ORDER BY id DESC LIMIT 1').get() as { query: string; results: string };
  expect(row.query).toBe('server');
  expect((JSON.parse(row.results) as Array<{ id: string }>).map((r) => r.id).sort()).toEqual([...ids].sort());
});

test('a read writes a document_access row with access_type "read"', async () => {
  const before = count("SELECT COUNT(*) AS n FROM document_access WHERE access_type = 'read'");
  const res = await asTenant('/api/read?id=obs-2');
  expect(res.status).toBe(200);
  expect(count("SELECT COUNT(*) AS n FROM document_access WHERE access_type = 'read'")).toBe(before + 1);
  const row = sqlite.prepare("SELECT document_id FROM document_access WHERE access_type = 'read' ORDER BY id DESC LIMIT 1").get() as { document_id: string };
  expect(row.document_id).toBe('obs-2');
});
