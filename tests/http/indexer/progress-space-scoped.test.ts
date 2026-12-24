// GET /api/indexer/progress shows a run to the space it is for (#3388): another space reads idle. Same for the health and root flags.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-progress-scope-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { default: routes } = await import('@/routes/indexer/routes.gen.ts');
const { indexingFlag } = await import('@/indexer/status.ts');
afterAll(() => { dbMod.closeDb(); dbMod.resetDefaultDatabaseForTests(':memory:'); rmSync(root, { recursive: true, force: true }); });

dbMod.sqlite.prepare("UPDATE indexing_status SET is_indexing = 0, progress_current = 3, progress_total = 10, error = 'embedder said boom', tenant_id = 'clinic' WHERE id = 1").run();
const progress = async (space: string | undefined) => {
  const res = await runWithTenant(space, () => routes.handle(new Request('http://local/api/indexer/progress')));
  return JSON.parse((await res.text()).replace(/^data: /, '')) as { status: string; current: number; total: number; error?: string };
};

test("clinic's run is clinic's: it sees counts and error text", async () => {
  expect(await progress('clinic')).toMatchObject({ status: 'error', current: 3, total: 10, error: 'embedder said boom' });
});

test('another space and the default space read idle, with no counts or error', async () => {
  for (const space of ['cedar', undefined]) {
    const p = await progress(space);
    expect(p).toEqual({ status: 'idle', current: 0, total: 0 });
  }
});

test('the root flag is true for the owning space only', () => {
  dbMod.sqlite.prepare('UPDATE indexing_status SET is_indexing = 1 WHERE id = 1').run();
  expect(runWithTenant('clinic', () => indexingFlag(dbMod.sqlite))).toBe(true);
  expect(runWithTenant('cedar', () => indexingFlag(dbMod.sqlite))).toBe(false);
  expect(runWithTenant(undefined, () => indexingFlag(dbMod.sqlite))).toBe(false);
});
