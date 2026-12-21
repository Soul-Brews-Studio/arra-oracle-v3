// 'default' can never be private: naming it in ORACLE_PRIVATE_SPACES changes nothing (#3374).
import { afterEach, expect, spyOn, test } from 'bun:test';
import { ask, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('default stays listed and readable with no token', async () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'default,*,relic', ORACLE_TENANT_TOKENS: undefined });
  try {
    expect((await ask('/api/tenants')).body.tenants.map((row: { id: string }) => row.id)).toContain('default');
    expect((await ask('/api/list')).status).toBe(200);
    expect((await ask('/api/list', { 'X-Oracle-Tenant': 'default' })).status).toBe(200);
  } finally { warn.mockRestore(); }
});
