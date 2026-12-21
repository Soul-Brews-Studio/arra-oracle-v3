// #3316 repair: with a token for the default tenant, the two static files a browser loads by URL (it cannot add a header
// to an import() or a <link>) stay open: Simple Mode's page and an installed plugin's page module or stylesheet. Neither
// holds a tenant's notes. Only a GET or HEAD of exactly those shapes passes; the plugin's data routes are still checked.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { defaultTenantRefusal } from '@/middleware/default-tenant.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
beforeEach(() => { process.env.ORACLE_TENANT_TOKENS = 'default=default-token'; });
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

const open = (path: string, method = 'GET') => defaultTenantRefusal(new Request(`http://local${path}`, { method })) === null;

test('Simple Mode and a plugin UI file open with no header; their neighbours and other methods do not', () => {
  for (const path of ['/simple', '/api/plugins/cube/ui/page.mjs', '/api/v1/plugins/cube/ui/page.css']) {
    expect(open(path)).toBe(true);
    expect(open(path, 'HEAD')).toBe(true);
    expect(open(path, 'POST')).toBe(false);
  }
  for (const path of ['/simple/x', '/api/plugins/cube', '/api/plugins/cube/ui', '/api/plugins/cube/ui/a/b.mjs', '/api/plugins/cube/data']) {
    expect(open(path)).toBe(false);
  }
});
