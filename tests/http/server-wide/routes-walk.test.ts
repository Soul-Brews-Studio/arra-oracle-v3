// Every route of core, asked with ARRA_API_TOKEN on a server whose owner is ORACLE_MCP_HTTP_TOKEN: which ones ask for the owner, whether the clients
// send the owner's token there, and which writes of the server-wide folders are open. The whole server as it is mounted, made-up data.
import { afterAll, expect, test } from 'bun:test';
import { ownerRoute } from '@/arra/loopback-base.ts';
import { HOST, MASTER, bearer } from './kit.ts';
import { mount } from '@tests/http/admin-surface/mounted.ts';
import { scanRoutes } from '../../../scripts/gen-routes.ts';

const API = 'made-up-api';
const { ask } = await mount({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: API });
const real = globalThis.fetch; // a read among them asks for the list of plugins: nobody is asked here
globalThis.fetch = Object.assign(async () => Response.json({}), real) as typeof fetch;
afterAll(() => { globalThis.fetch = real; });
const ROUTES = scanRoutes().routes.filter((r) => r.method !== 'WS').map(({ dir, method, path }) => ({ dir, method: method === 'ALL' ? 'POST' : method, path, at: path.replace(/:tier/, 'inbox').replace(/:\w+\??|\*/g, 'zz') }));
const isWrite = (method: string) => method !== 'GET';
/** The answer names the token that opens it: the route asked for the owner. */
const asksOwner = async (method: string, at: string): Promise<boolean> => {
  const answer = ask(method, at.replace(/^\/api\//, '/api/v1/'), HOST, bearer(API)).then(async (res) => res.status === 403 && (await res.text()).includes('ORACLE_MCP_HTTP_TOKEN is: send that one'));
  return Promise.race([answer, Bun.sleep(3000).then(() => false)]); // a stream does not end, and was let in
};

/** Writes of these folders that a caller who is not the owner may send. A new write is the owner's until it is named here and in the folder's index.ts. */
const FOLDERS = ['menu', 'tiers', 'content-types', 'settings', 'tenants', 'compat', 'plugins'];
const OPEN = ['POST /api/tiers/resolve', 'POST /api/tiers/move', 'POST /api/tiers/tool/:verb', 'POST /api/capture'];

test('the server-wide folders: every write asks for the owner but the ones named', async () => {
  const writes = ROUTES.filter((r) => FOLDERS.includes(r.dir) && isWrite(r.method)), open: string[] = [];
  expect([...new Set(writes.map((r) => r.dir))].sort()).toEqual([...FOLDERS].sort());
  for (const { method, path, at } of writes) if (!(await asksOwner(method, at))) open.push(`${method} ${path}`);
  expect(open.sort()).toEqual([...OPEN].sort());
}, 60_000);

/** Its one client says so itself: import-obsidian, `ownerOnly` (tests/http/arra/owner-clients-two-tokens.test.ts). */
const SAID_BY_ITS_CLIENT = ['PATCH /api/doc/:id'];

test('where the server asks for the owner, the clients send the owner\'s token first', async () => {
  const owners: string[] = [], missed: string[] = [];
  for (const { method, path, at } of ROUTES) if (await asksOwner(method, at)) { owners.push(path); if (!ownerRoute(at, method)) missed.push(`${method} ${path}`); }
  expect(owners.length).toBeGreaterThan(50);
  expect(missed).toEqual(SAID_BY_ITS_CLIENT);
}, 120_000);

test('a method or a path below these folders that no route has asks for the owner too', async () => {
  for (const [method, at] of [['DELETE', '/api/tiers'], ['POST', '/api/tiers'], ['PUT', '/api/tiers/learning'], ['DELETE', '/api/tiers/learning'], ['POST', '/api/tiers/zz'], ['POST', '/api/tiers/zz/more'], ['DELETE', '/api/tenants/zz'], ['PATCH', '/api/tenants/zz'], ['PUT', '/api/capture'], ['DELETE', '/api/send']] as const) {
    expect([method, at, await asksOwner(method, at)]).toEqual([method, at, true]);
  }
});
