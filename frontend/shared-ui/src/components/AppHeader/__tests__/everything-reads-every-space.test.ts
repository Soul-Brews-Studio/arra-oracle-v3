/**
 * Choosing "Everything" makes Search and the Feed read every space (#3299): the picker counts every space's notes, so
 * the reads behind those pages must reach every space too. pickSpace('all') used to clear the tenant: the pages then
 * read the default tenant's share while the label said every space. Now it sets the all-spaces marker, which rides on
 * GET /api/search and /api/list only (the server answers those across tenants and refuses the marker elsewhere).
 */
import { beforeAll, expect, test } from 'bun:test';

const sent: Array<{ path: string; method: string; tenant: string | null }> = [];
const data = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
g.window = {
  location: { reload: () => {}, href: 'http://studio.test/', origin: 'http://studio.test', protocol: 'http:', hostname: 'studio.test', port: '' }, // a real page has an address: with none, nothing is sent (#3388)
  dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {},
  fetch: async (input: string, init?: RequestInit) => {
    sent.push({ path: new URL(input, 'http://studio.test').pathname, method: init?.method ?? 'GET', tenant: new Headers(init?.headers).get('X-Oracle-Tenant') });
    return Response.json({});
  },
};

let space: typeof import('../../../space');
let spaces: typeof import('../use-spaces');
beforeAll(async () => {
  space = await import('../../../space');
  spaces = await import('../use-spaces');
});

const ask = async (path: string, method = 'GET') => {
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch(path, { method });
  return sent[0]!.tenant;
};

test('Everything: search and the feed ask every space; other pages and every write do not', async () => {
  space.setTenant('blue-river');
  spaces.pickSpace('all', { id: 'tenant:blue-river', label: 'blue-river', docs: 1, role: 'oracle' });
  expect(space.getTenant()).toBe(space.ALL_SPACES);
  expect(space.getSpace()).toBe('all');
  expect(await ask('/api/list?type=all&limit=20&offset=0')).toBe('*');
  expect(await ask('/api/v1/search?q=trust')).toBe('*');
  expect(await ask('/api/stats')).toBeNull();
  expect(await ask('/api/search/chain?q=x')).toBeNull();
  expect(await ask('/api/learn', 'POST')).toBeNull();
});

test('picking an organisation, then Everything again, then this machine', async () => {
  spaces.pickSpace('tenant:cedar', { id: 'all', label: 'Everything', docs: 3, role: null });
  expect(await ask('/api/list')).toBe('cedar');
  expect(await ask('/api/stats')).toBe('cedar');
  spaces.pickSpace('all', { id: 'tenant:cedar', label: 'cedar', docs: 1, role: 'oracle' });
  expect(await ask('/api/list')).toBe('*');
  spaces.pickSpace('self', { id: 'all', label: 'Everything', docs: 3, role: null });
  expect(space.getTenant()).toBe('');
  expect(await ask('/api/list')).toBeNull();
});

test('Everything also opens a card: GET /api/doc/<id> asks every space; an explicit tenant header is kept', async () => {
  spaces.pickSpace('all', { id: 'self', label: 'x', docs: 1, role: null });
  expect(space.getTenant()).toBe(space.ALL_SPACES);
  expect(await ask(`/api/v1/doc/${encodeURIComponent('plugin_library_demo#12')}`)).toBe('*');
  expect(await ask('/api/doc/a/b')).toBeNull();
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch('/api/list', { headers: { 'X-Oracle-Tenant': 'cedar' } });
  expect(sent[0]!.tenant).toBe('cedar');
  space.setTenant('blue-river');
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch('/api/stats', { headers: { 'X-Oracle-Tenant': 'cedar' } });
  expect(sent[0]!.tenant).toBe('cedar');
});
