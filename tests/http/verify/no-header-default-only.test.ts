// #3313: GET /api/verify with no tenant header read oracle_documents for every tenant, so each other tenant's
// source_file came back in "orphaned" even with per-tenant tokens set. No header reads the default tenant's rows.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dataDir = tempDir('arra-verify-noheader-data-');
const repoRoot = tempDir('arra-verify-noheader-repo-');
const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, repo: process.env.ORACLE_REPO_ROOT, tokens: process.env.ORACLE_TENANT_TOKENS, master: process.env.ORACLE_MCP_HTTP_TOKEN };
process.env.ORACLE_DATA_DIR = dataDir;
process.env.ORACLE_DB_PATH = path.join(dataDir, 'oracle.db');
process.env.ORACLE_REPO_ROOT = repoRoot;

const dbModule = await import('@/db/index.ts');
dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const { default: verifyRoutes } = await import('@/routes/verify/index.ts');

fs.mkdirSync(path.join(repoRoot, 'ψ/memory/learnings'), { recursive: true }); // the folder the run walks
const now = Date.now();
const selfGone = 'ψ/memory/learnings/self-gone.md';
const cedarGone = 'ψ/memory/learnings/cedar-gone.md';
for (const [id, tenantId, sourceFile] of [['self-gone', 'default', selfGone], ['cedar-gone', 'cedar', cedarGone]]) {
  dbModule.db.insert(dbModule.oracleDocuments).values({
    id, tenantId, type: 'learning', concepts: '[]', sourceFile, createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'test',
  }).run();
}

afterAll(() => {
  for (const [key, name] of [['data', 'ORACLE_DATA_DIR'], ['db', 'ORACLE_DB_PATH'], ['repo', 'ORACLE_REPO_ROOT'], ['tokens', 'ORACLE_TENANT_TOKENS'], ['master', 'ORACLE_MCP_HTTP_TOKEN']] as const) {
    if (saved[key] === undefined) delete process.env[name]; else process.env[name] = saved[key];
  }
});

test('no tenant header: GET /api/verify lists no other tenant\'s source_file', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  process.env.ORACLE_MCP_HTTP_TOKEN = 'made-up-master';
  const res = await createTenantFetch((request) => verifyRoutes.handle(request))(new Request('http://local/api/verify', { headers: { authorization: 'Bearer made-up-master' } }));
  const body = await res.json() as { orphaned: string[]; mismatches: Array<{ sourceFile: string }> };
  expect(res.status).toBe(200);
  expect(body.orphaned).toContain(selfGone);
  expect(body.orphaned).not.toContain(cedarGone);
  expect(body.mismatches.map((item) => item.sourceFile)).not.toContain(cedarGone);
});
