// The learn routes behind the tenant fetch layer, on a temp database and a temp repo root (#3328 tests).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const root = tempDir('arra-learn-tenant-');
export const repoRoot = path.join(root, 'repo');
mkdirSync(path.join(repoRoot, 'ψ/memory/learnings'), { recursive: true });
mkdirSync(path.join(root, 'home'), { recursive: true });
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.ORACLE_REPO_ROOT = repoRoot;

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const handler = createTenantFetch((request) => learnRoutes.handle(request));

export async function postLearn(body: unknown, headers: Record<string, string> = {}) {
  const res = await handler(new Request('http://local/api/learn', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() as any };
}
