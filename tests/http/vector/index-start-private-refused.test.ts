/** POST /api/vector/index/start for a private space is a 409 and starts no job (#3383). */
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';
import { cleanup, indexer } from './index-rebuild-kit.ts';

const saved = process.env.ORACLE_PRIVATE_SPACES;
process.env.ORACLE_PRIVATE_SPACES = 'relic';
const savedTokens = process.env.ORACLE_TENANT_TOKENS;
process.env.ORACLE_TENANT_TOKENS = 'relic=relic-secret';
afterAll(() => { cleanup(); if (savedTokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = savedTokens; if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved; });

test('a relic run returns 409 and the indexer job stays idle', async () => {
  const before = indexer.job;
  const app = new Elysia().use((await import('@/routes/vector/index-start.ts')).default);
  const res = await createTenantFetch((r) => app.handle(r))(new Request('http://local/api/vector/index/start', {
    method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'relic', 'X-Oracle-Tenant-Token': 'relic-secret' }, body: JSON.stringify({ source: 'sqlite' }),
  }));
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: 'private space is keyword-only: no vector index (#3383)' });
  expect(indexer.job).toBe(before);
});
