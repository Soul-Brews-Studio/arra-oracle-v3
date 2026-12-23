// One rule for every write of this server: a page of another site cannot send one (src/middleware/cross-site-writes.ts).
import { expect, test } from 'bun:test';
import { OPEN_TO_OTHER_SITES, createCrossSiteWritesFetch } from '@/middleware/cross-site-writes.ts';
import { middlewareSwitches } from '@/middleware/switches.ts';
import { HOSTED, OWN_PAGE, bearer, from, serverWide, type Headers_ } from './kit.ts';

const { send, sqlite } = await serverWide();
const notes = () => (sqlite.query('SELECT (SELECT count(*) FROM oracle_documents) + (SELECT count(*) FROM trace_log) AS n').get() as { n: number }).n;
const WRITES: Array<[string, string, unknown?]> = [['POST', 'learn', { pattern: 'a made-up note' }], ['POST', 'traces', { query: 'zz' }], ['POST', 'handoff', { content: 'zz' }], ['POST', 'verify', { check: false }], ['POST', 'auth/logout'],
  ['PUT', 'learn/zz-note', { content: 'zz' }], ['DELETE', 'menu/1'], ['POST', 'zz-a-plugin/route'], ['POST', 'federation/zz']];
const other = 'https://zz.example.test';

test('from another site: 403 with the reason on every route, and nothing is written', async () => {
  const before = notes();
  for (const headers of [from(other), { origin: other }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }] as Headers_[]) for (const [method, path, body] of WRITES) {
    const got = await send(method, path, headers, body);
    expect([path, got.status, got.text.includes('Refused: this request came from another')]).toEqual([path, 403, true]);
    expect(got.headers.get('access-control-allow-origin')).toBeNull();
  }
  expect(notes()).toBe(before);
});
test('no browser, this server\'s own page and a listed origin are not touched by it', async () => {
  for (const headers of [{}, OWN_PAGE, from(HOSTED), from('http://localhost:3000')] as Headers_[]) for (const [method, path] of WRITES.filter(([, path]) => path !== 'menu/1' && path !== 'verify')) { // these two ask for the owner, whose rule has the same sentence
    expect([path, (await send(method, path, headers, {})).text.includes('Refused: this request came from')]).toEqual([path, false]);
  }
  expect((await send('POST', 'learn', from(HOSTED), { pattern: 'a made-up note', id: 'zz-from-hosted' })).status).toBeLessThan(300);
});
test('with two different tokens set, either one from another site\'s page is let past this rule, and a wrong one is not', async () => {
  Object.assign(process.env, { ORACLE_MCP_HTTP_TOKEN: 'made-up-master', ARRA_API_TOKEN: 'made-up-api' });
  try {
    const refused = async (token: string) => (await send('POST', 'learn', { ...from(other), ...bearer(token) }, { pattern: 'a made-up note' })).text.includes('Refused: this request came from another');
    expect([await refused('made-up-api'), await refused('made-up-master'), await refused('made-up-wrong')]).toEqual([false, false, true]);
    expect((await send('POST', 'learn', { ...from(other), ...bearer('made-up-api') }, { pattern: 'a made-up note', id: 'zz-by-the-api-token' })).status).toBeLessThan(300);
  } finally { delete process.env.ORACLE_MCP_HTTP_TOKEN; delete process.env.ARRA_API_TOKEN; }
});
test('a read is not judged here, and the rule cannot be switched off', async () => {
  expect((await send('GET', 'tiers', from(other))).status).toBe(200);
  expect(middlewareSwitches({ ORACLE_DISABLE_MIDDLEWARE: 'cross-site-writes' }).refused.map((r) => r.name)).toEqual(['cross-site-writes']);
});
test('the list of exceptions is /mcp, with its reason; a path that only starts like it is no exception', async () => {
  expect(Object.keys(OPEN_TO_OTHER_SITES)).toEqual(['/mcp']);
  const ask = createCrossSiteWritesFetch(() => new Response('on'));
  const status = async (path: string) => (await ask(new Request(`http://localhost:4000${path}`, { method: 'POST', headers: from(other) }))).status;
  expect([await status('/mcp'), await status('/mcp/'), await status('/mcp/zz'), await status('/mcpzz')]).toEqual([200, 200, 403, 403]);
});
