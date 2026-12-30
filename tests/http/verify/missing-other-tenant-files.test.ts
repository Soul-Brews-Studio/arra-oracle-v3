// #3388: GET /api/verify with no header listed a disk file another tenant indexed as "missing" (path names across tenants).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-verify-missing-data-'));
const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-verify-missing-repo-'));
const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, repo: process.env.ORACLE_REPO_ROOT };
process.env.ORACLE_DATA_DIR = dataDir;
process.env.ORACLE_DB_PATH = path.join(dataDir, 'oracle.db');
process.env.ORACLE_REPO_ROOT = repoRoot;
const dbModule = await import('@/db/index.ts');
dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const { default: verifyRoutes } = await import('@/routes/verify/routes.gen.ts');

const dir = path.join(repoRoot, 'ψ/memory/learnings');
fs.mkdirSync(dir, { recursive: true });
for (const f of ['cedar-file.md', 'free-file.md']) fs.writeFileSync(path.join(dir, f), 'x');
const now = Date.now();
dbModule.db.insert(dbModule.oracleDocuments).values({
  id: 'cedar-1', tenantId: 'cedar', type: 'learning', concepts: '[]', sourceFile: 'ψ/memory/learnings/cedar-file.md',
  createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'test',
}).run();

afterAll(() => {
  dbModule.closeDb();
  for (const [key, name] of [['data', 'ORACLE_DATA_DIR'], ['db', 'ORACLE_DB_PATH'], ['repo', 'ORACLE_REPO_ROOT']] as const) {
    if (saved[key] === undefined) delete process.env[name]; else process.env[name] = saved[key];
  }
  fs.rmSync(dataDir, { recursive: true }); fs.rmSync(repoRoot, { recursive: true });
});

test("no header: another tenant's disk file is not listed missing; an unindexed one still is", async () => {
  const res = await createTenantFetch((request) => verifyRoutes.handle(request))(new Request('http://local/api/verify'));
  const body = await res.json() as { missing: string[] };
  expect(res.status).toBe(200);
  expect(body.missing).toContain('ψ/memory/learnings/free-file.md');
  expect(body.missing).not.toContain('ψ/memory/learnings/cedar-file.md');
});
