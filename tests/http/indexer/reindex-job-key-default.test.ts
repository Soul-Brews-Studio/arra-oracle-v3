/** A no-header reindex and an explicit `default` reindex are the same job key, and the run keeps the request's tenant context (#3374). */
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import reindexRoute from '@/routes/indexer/reindex.ts';
import { createTenantFetch, currentTenantId, TENANT_HEADER } from '@/middleware/tenant.ts';

test('no header and X-Oracle-Tenant: default share one job; the run sees no tenant', async () => {
  let release!: () => void;
  const seen: Array<string | undefined> = [];
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const app = new Elysia().use(reindexRoute.with({
    resolveRepoRoot: () => '/tmp/none',
    runFull: async () => { seen.push(currentTenantId()); await gate; return { ok: true } as any; },
    runRetros: async () => ({ ok: true } as any),
    runRetroFile: async () => ({ ok: true } as any),
  }));
  const fetcher = createTenantFetch((request) => app.handle(request));
  const post = (headers: Record<string, string>) => fetcher(new Request('http://local/api/indexer/reindex', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ wait: false }),
  }));
  expect((await post({})).status).toBe(200);
  expect((await post({ [TENANT_HEADER]: 'default' })).status).toBe(409);
  expect((await post({ [TENANT_HEADER]: 'acme' })).status).toBe(200);
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(seen[0]).toBeUndefined();
});
