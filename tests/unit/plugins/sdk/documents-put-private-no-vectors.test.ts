// #3383: host.documents.put inside a private space stores and indexes full text, and never queues a vector job.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../../../plugins/sdk/_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const saved = process.env.ORACLE_PRIVATE_SPACES;
beforeAll(async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  env = await openSdkTestDb();
  (await import('@/plugins/sdk/documents-index.ts')).setHostIndexModels(() => ({ m: { collection: 'c' } }));
});
afterAll(() => {
  void import('@/plugins/sdk/documents-index.ts').then((m) => m.setHostIndexModels(null));
  env.close();
  if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
});

test('relic put: stored, FTS row present, jobs 0; default put: one job', async () => {
  const { putPluginDocuments } = await import('@/plugins/sdk/documents-put.ts');
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const q = (sql: string) => (env.dbMod.sqlite.query(sql).get() as { n: number }).n;
  const priv = await runWithTenant('relic', () => putPluginDocuments('x', [{ id: 'n1', type: 'memory', content: 'wombat private' }]));
  expect(priv).toMatchObject({ ids: ['plugin_x_n1'], jobs: 0, errors: [] });
  expect(q("SELECT COUNT(*) AS n FROM oracle_fts WHERE content LIKE '%wombat%'")).toBe(1);
  expect(q('SELECT COUNT(*) AS n FROM indexing_jobs')).toBe(0);
  const pub = await putPluginDocuments('x', [{ id: 'n2', type: 'memory', content: 'public words' }]);
  expect(pub.jobs).toBe(1);
});
