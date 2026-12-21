// GET /api/indexer/vaults: the vault scanner over the indexer's own root (ORACLE_REPO_ROOT), with the documents this space
// already holds per project. Read only; there is no query parameter that points it elsewhere.
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const saved = { root: process.env.ORACLE_REPO_ROOT, data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vaults-route-'));
const root = path.join(tmp, 'vault');
process.env.ORACLE_REPO_ROOT = root;
process.env.ORACLE_DATA_DIR = path.join(tmp, 'data');
process.env.ORACLE_DB_PATH = path.join(tmp, 'data', 'oracle.db');
fs.mkdirSync(process.env.ORACLE_DATA_DIR, { recursive: true });
const put = (rel: string) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '# x\n'); };
put('github.com/acme/one-oracle/ψ/memory/learnings/a.md');
put('github.com/acme/one-oracle/ψ/learn/o/r/origin/README.md');

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
dbMod.sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, project, concepts, created_at, updated_at, indexed_at)
  VALUES ('d1', 'default', 'learning', 'x', 'github.com/acme/one-oracle', '[]', 1, 1, 1)`).run();
const { default: routes } = await import('@/routes/indexer/routes.gen.ts');

afterAll(() => {
  dbMod.closeDb();
  for (const [k, v] of [['ORACLE_REPO_ROOT', saved.root], ['ORACLE_DATA_DIR', saved.data], ['ORACLE_DB_PATH', saved.db]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('lists the vault with its areas, its clone noise and its indexed count', async () => {
  const res = await routes.handle(new Request('http://local/api/indexer/vaults'));
  expect(res.status).toBe(200);
  const body = await res.json() as { root: string; vaults: Array<{ project: string; files: number; noiseFiles: number; indexed: number }> };
  expect(body.root).toBe(root);
  expect(body.vaults).toHaveLength(1);
  expect(body.vaults[0]).toMatchObject({ project: 'github.com/acme/one-oracle', files: 2, noiseFiles: 1, indexed: 1 });
});
