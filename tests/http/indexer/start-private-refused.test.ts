/** POST /api/indexer/start for a private space is a 409: nothing embedded, no manifest rows (#3383). */
import { afterAll, expect, test } from 'bun:test';
import { runStart, seedDoc, tenantIndexerDb } from './start-kit.ts';

const saved = process.env.ORACLE_PRIVATE_SPACES;
process.env.ORACLE_PRIVATE_SPACES = 'relic';
const savedTokens = process.env.ORACLE_TENANT_TOKENS;
process.env.ORACLE_TENANT_TOKENS = 'relic=relic-secret';
afterAll(() => { if (savedTokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = savedTokens; if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved; });

test('a relic run returns 409, writes no vectors and no manifest rows', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'r1', 'relic', 'secret notes', 1);
  const stores = { main: [], entities: [] };
  const { res, body } = await runStart(sqlite, { stores, tenant: 'relic', headers: { 'X-Oracle-Tenant-Token': 'relic-secret' } });
  expect(res.status).toBe(409);
  expect(body.error).toBe('private space is keyword-only: no vector index (#3383)');
  expect(stores.main).toEqual([]);
  expect(stores.entities).toEqual([]);
  expect((sqlite.prepare('SELECT COUNT(*) AS n FROM vector_index_manifest').get() as { n: number }).n).toBe(0);
  sqlite.close();
});

test('the default space still starts', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'd1', 'default', 'public notes', 1);
  const { res } = await runStart(sqlite);
  expect(res.status).toBe(200);
  sqlite.close();
});
