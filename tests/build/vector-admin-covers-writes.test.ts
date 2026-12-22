// A new write route under src/routes/vector must be covered by the store-admin gate without anyone remembering to add it.
// Every non-GET entry in the folder's route table, the export routes and the sidecar passthrough: with tenant tokens set and no
// credential, a request through src/routes/vector/index.ts is a 401 or 403, never a 2xx/4xx from the route itself.
import { expect, test } from 'bun:test';
import { createVectorApi } from '@/routes/vector/index.ts';
import { ROUTES } from '@/routes/vector/routes.gen.ts';

const ENV = { ORACLE_TENANT_TOKENS: '{"acme":"acme-secret"}' };
const specs = ROUTES.map((r) => r.spec.split(' ') as [string, string]);
const gated = specs.filter(([method, path]) => method !== 'GET' || path.startsWith('/api/vector/export'));
const concrete = (path: string) => path.replace(/:[A-Za-z0-9_]+/g, 'x');

test('the folder has write routes to cover', () => expect(gated.length).toBeGreaterThan(15));

for (const [method, path] of [...gated, ['GET', '/api/vector-db/vectors/export'], ['DELETE', '/api/vector-db/vectors/collection']]) {
  test(`${method} ${path} is refused without a credential`, async () => {
    const res = await createVectorApi(ENV).handle(new Request(`http://local${concrete(path)}`, { method }));
    expect([401, 403]).toContain(res.status);
  });
}
