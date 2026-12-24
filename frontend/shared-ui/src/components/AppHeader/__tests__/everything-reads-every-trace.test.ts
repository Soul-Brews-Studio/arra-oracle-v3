/**
 * Everything on the Traces page (#3369): the trace list and one trace by id ask every space; a trace's chain,
 * linked-chain, distill and link do not (the server answers those in one space only and refuses the marker).
 */
import { beforeAll, expect, test } from 'bun:test';

const sent: Array<{ tenant: string | null }> = [];
const data = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
g.window = {
  location: { reload: () => {}, href: 'http://studio.test/', origin: 'http://studio.test', protocol: 'http:', hostname: 'studio.test', port: '' }, // a real page has an address: with none, nothing is sent (#3388)
  dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {},
  fetch: async (_input: string, init?: RequestInit) => {
    sent.push({ tenant: new Headers(init?.headers).get('X-Oracle-Tenant') });
    return Response.json({});
  },
};

let space: typeof import('../../../space');
beforeAll(async () => { space = await import('../../../space'); });

const ask = async (path: string, init: RequestInit = {}) => {
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch(path, init);
  return sent[0]!.tenant;
};

test('Everything: the trace list and a trace by id ask every space', async () => {
  space.setTenant(space.ALL_SPACES);
  expect(await ask('/api/traces?limit=20')).toBe('*');
  expect(await ask('/api/traces/x')).toBe('*');
  expect(await ask('/api/v1/traces/x')).toBe('*');
});

test('Everything: chain, linked-chain, distill and link of a trace do not carry the marker', async () => {
  space.setTenant(space.ALL_SPACES);
  expect(await ask('/api/traces/x/chain')).toBeNull();
  expect(await ask('/api/traces/x/linked-chain')).toBeNull();
  expect(await ask('/api/traces/x/distill', { method: 'POST' })).toBeNull();
  expect(await ask('/api/traces/x/link', { method: 'POST' })).toBeNull();
  expect(await ask('/api/traces', { method: 'POST' })).toBeNull();
});

test('Everything: the page naming the trace\'s own space keeps that header', async () => {
  space.setTenant(space.ALL_SPACES);
  expect(await ask('/api/traces/x/linked-chain', { headers: { 'X-Oracle-Tenant': 'cedar' } })).toBe('cedar');
  expect(await ask('/api/traces/x/distill', { method: 'POST', headers: { 'X-Oracle-Tenant': 'cedar' } })).toBe('cedar');
});
