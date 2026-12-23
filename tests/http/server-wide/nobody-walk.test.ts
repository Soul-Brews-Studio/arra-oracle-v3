// Every route of core that is no read, asked by nobody: a person of the tailnet who is no admin, and a request from another machine without any login.
// What is not refused is named here with the reason. The whole server as it is mounted, made-up data.
import { expect, test } from 'bun:test';
import { HOST, MASTER, OWN_PAGE, login } from './kit.ts';
import { mount } from '@tests/http/admin-surface/mounted.ts';
import { scanRoutes } from '../../../scripts/gen-routes.ts';

const { serve } = await mount({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' });

const NOTE = 'a note, a link or a trace of the space it names; a space with a credential of its own asks for it', OWN_LOCK = 'the way in and out of a sign-in';
const OPEN: Record<string, string> = {
  ...Object.fromEntries(['POST /api/learn', 'PUT /api/learn/:id', 'DELETE /api/learn/:id', 'POST /api/doc', 'PATCH /api/doc/:id', 'POST /api/handoff', 'POST /api/research/note', 'POST /api/supersede', 'POST /api/supersede/document',
    'POST /api/traces', 'POST /api/traces/from-search', 'POST /api/traces/:id/distill', 'POST /api/traces/:id/link', 'DELETE /api/traces/:id/link', 'POST /api/tiers/tool/:verb'].map((name) => [name, NOTE])),
  'POST /api/tiers/move': 'one note; into a tier that paired oracles read it asks for the owner (move-that-shares.test.ts)',
  'POST /api/tiers/resolve': 'a dry run counts; with dry_run false it asks for the owner (below)',
  'POST /api/v1/search/chain': 'a read with a body',
  'POST /api/capture': 'answers that nothing was captured; stores and sends nothing (below)',
  ...Object.fromEntries(['POST /api/auth/login', 'POST /api/auth/logout', 'POST /api/auth/passkey/login/options', 'POST /api/auth/passkey/login/verify'].map((name) => [name, OWN_LOCK])),
};
/** A person of the tailnet mints a token of their own, read only: Connect. */
const OWN_TOKEN = 'POST /api/connect/token';
/** Where the shape of the body is read before the caller is judged: a good one. */
const BODY: Record<string, object> = {
  'POST /api/arra/hub/revoke': { id: 'zz' }, 'POST /api/arra/hubs/leave': { name: 'zz' }, 'POST /api/arra/join': { url: 'http://zz.example.test', code: 'zz' }, 'POST /api/arra/retire': { thing: 'zz', successor: 'zy', why: 'zz' },
  'POST /api/connect/members/:id/scope': { scope: 'read' }, 'POST /api/indexer/vaults/ingest': { projects: ['github.com/zz/zz'] },
};
const WRITES = scanRoutes().routes.filter((r) => !['GET', 'WS'].includes(r.method)).map((r) => ({ name: `${r.method} ${r.path}`, method: r.method === 'ALL' ? 'POST' : r.method, at: r.path.replace(/^\/api\/(v1\/)?/, '/api/v1/').replace(/:\w+\??|\*/g, 'zz') }));
const ask = (method: string, at: string, headers: Record<string, string>, body: object) => serve(new Request(`http://${HOST}${at}`, { method, headers: { host: HOST, 'x-arra-peer-ip': '127.0.0.1', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
const NOBODY: Array<[string, Record<string, string>, string[]]> = [
  ['a person of the tailnet who is no admin', login('ann@acme.test'), [OWN_TOKEN]], ["the same from Studio's own page", { ...login('ann@acme.test'), ...OWN_PAGE }, [OWN_TOKEN]],
  ['another machine, no login', { 'x-arra-peer-ip': '192.168.1.9' }, []],
];

for (const [who, headers, more] of NOBODY) test(`${who}: every write is refused, but for the ones named`, async () => {
  expect(WRITES.length).toBeGreaterThan(90);
  const open: string[] = [];
  for (const { name, method, at } of WRITES) if (![401, 403].includes((await ask(method, at, headers, BODY[name] ?? {})).status)) open.push(name);
  expect(open.sort()).toEqual([...Object.keys(OPEN), ...more].sort());
  expect([401, 403]).toContain((await ask('POST', '/api/v1/tiers/resolve', headers, { dry_run: false })).status);
}, 60_000);

test('POST /api/capture says that nothing was captured, and nothing was', async () => {
  const { sqlite } = await import('@/db/index.ts');
  const changes = () => (sqlite.query('SELECT total_changes() AS n').get() as { n: number }).n;
  const before = changes(), real = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = Object.assign(async () => { sent += 1; return new Response(); }, real) as typeof fetch;
  try { expect(await (await ask('POST', '/api/v1/capture', login('ann@acme.test'), { text: 'zz made-up' })).json()).toMatchObject({ captured: false, fields: ['text'] }); } finally { globalThis.fetch = real; }
  expect([changes() - before, sent]).toEqual([0, 0]);
});
