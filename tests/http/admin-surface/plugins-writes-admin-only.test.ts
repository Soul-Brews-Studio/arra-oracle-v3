// Every plugin write (install, uninstall, catalog, indexes, state, toggle) changes the whole store: admins only (#3388). Reads stay open.
import { expect, test } from 'bun:test';
import { createRoutes } from '@/routes/plugins/index.ts';
import { ADMIN_ENV, SPACE, TENANTS_ONLY_ENV, asLogin, asMaster, send } from './kit.ts';

const registry = (() => ({ plugins: [], list: () => [] })) as never;
const app = (env: Record<string, string | undefined>) => createRoutes({ registry } as never, env);
const WRITES: Array<[string, string]> = [
  ['POST', '/api/plugins/install'], ['POST', '/api/plugins/uninstall'], ['POST', '/api/plugins/catalog-switch'],
  ['POST', '/api/plugins/catalog/demo'], ['POST', '/api/plugins/indexes'], ['POST', '/api/plugins/indexes/action'],
  ['PUT', '/api/plugins/indexes/default'], ['DELETE', '/api/plugins/indexes/demo'],
  ['PATCH', '/api/plugins/demo/state'], ['POST', '/api/plugins/demo/toggle'],
];

for (const [method, path] of WRITES) {
  test(`${method} ${path}: a space token is 403, no credential is 401, a guest login is 403`, async () => {
    expect((await send(app(TENANTS_ONLY_ENV), method, path, SPACE, {})).status).toBe(403);
    expect((await send(app(TENANTS_ONLY_ENV), method, path, {}, {})).status).toBe(401);
    expect((await send(app(ADMIN_ENV), method, path, asLogin('guest@acme.test'), {})).status).toBe(403);
  });
  const byToken = path.includes('/indexes'); // where plugins are listed: no login sets it
  test(`${method} ${path}: the master passes the gate, an admin login ${byToken ? 'does not' : 'too'}`, async () => {
    for (const headers of [asMaster(), asLogin('boss@acme.test')]) {
      const { status } = await send(app(ADMIN_ENV), method, path, headers, {});
      expect([401, 403].includes(status)).toBe(byToken && !('authorization' in headers));
    }
  });
}

test('a read (GET /api/plugins/catalog) is not gated for a space token', async () => {
  const { status } = await send(app(TENANTS_ONLY_ENV), 'GET', '/api/plugins/catalog', SPACE);
  expect([401, 403]).not.toContain(status);
});
