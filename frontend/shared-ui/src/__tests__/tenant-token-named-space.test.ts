/** #3388: a request that names its own space (the vault ingest poll) still carries the token; its space header is kept as sent. */
import { beforeAll, expect, test } from 'bun:test';

const sent: Array<{ tenant: string | null; token: string | null }> = [];
const data = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
const location = { origin: 'https://studio.buildwithoracle.com', hostname: 'studio.buildwithoracle.com', port: '', protocol: 'https:', search: '', href: 'https://studio.buildwithoracle.com/' };
g.window = {
  location,
  fetch: async (_input: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    sent.push({ tenant: h.get('X-Oracle-Tenant'), token: h.get('X-Oracle-Tenant-Token') });
    return Response.json({});
  },
};

let space: typeof import('../space');
beforeAll(async () => { space = await import('../space'); });

test('a page-named space keeps its header and gains the token', async () => {
  space.setTenant('clinic');
  space.setTenantToken('tok');
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch('/api/indexer/vaults/ingest/x', { headers: { 'X-Oracle-Tenant': 'cedar' } });
  expect(sent[0]).toEqual({ tenant: 'cedar', token: 'tok' });
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch('/api/x', { headers: { 'X-Oracle-Tenant': 'cedar', 'X-Oracle-Tenant-Token': 'own' } });
  expect(sent[0]).toEqual({ tenant: 'cedar', token: 'own' });
  space.setTenant('');
  space.setTenantToken('');
});
