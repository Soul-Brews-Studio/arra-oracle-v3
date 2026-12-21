/**
 * #3316: where the server has a token for the default tenant it asks it of every request with no tenant too. Studio
 * keeps working there when the token is set: it rides as X-Oracle-Tenant-Token on every /api request, with or without
 * a tenant, and never on anything else. No token set = requests go out exactly as before.
 */
import { beforeAll, expect, test } from 'bun:test';

const sent: Array<{ tenant: string | null; token: string | null }> = [];
const data = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
g.window = {
  fetch: async (_input: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    sent.push({ tenant: h.get('X-Oracle-Tenant'), token: h.get('X-Oracle-Tenant-Token') });
    return Response.json({});
  },
};

let space: typeof import('../space');
beforeAll(async () => { space = await import('../space'); });

const ask = async (path: string) => {
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch(path);
  return sent[0]!;
};

test('no tenant, a token set: the token rides on /api, not elsewhere', async () => {
  space.setTenant('');
  space.setTenantToken('default-token');
  expect(await ask('/api/v1/stats')).toEqual({ tenant: null, token: 'default-token' });
  expect(await ask('/api/tenants')).toEqual({ tenant: null, token: 'default-token' });
  expect(await ask('/assets/app.js')).toEqual({ tenant: null, token: null });
});

test('a tenant and a token both ride; clearing the token sends what Studio sent before', async () => {
  space.setTenant('cedar');
  expect(await ask('/api/list')).toEqual({ tenant: 'cedar', token: 'default-token' });
  space.setTenantToken('');
  expect(await ask('/api/list')).toEqual({ tenant: 'cedar', token: null });
  space.setTenant('');
  expect(await ask('/api/list')).toEqual({ tenant: null, token: null });
});
