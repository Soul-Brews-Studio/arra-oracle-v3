// ARRA_API_TOKEN and ORACLE_MCP_HTTP_TOKEN set to two values: a request carries one Bearer, so the master token alone opens a closed route and passes the /api layer; the other one opens what it did.
import { afterEach, expect, test } from 'bun:test';
import { proxyToolCall } from '@/mcp/http-proxy.ts';
import { CLOSED, MASTER, bearer, masterKit } from './kit.ts';

const API = 'made-up-api-token';
let kit: Awaited<ReturnType<typeof masterKit>>;
let server: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => { server?.stop(true); server = undefined; kit.close(); });
const shut = (status: number) => status === 401 || status === 403;

for (const layer of ['ARRA_API_TOKEN', 'ARRA_API_KEY']) test(`${layer} beside it: the master token opens every closed route, and the open ones`, async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER, [layer]: API });
  for (const [method, path] of CLOSED) expect([method, path, shut((await kit.askServer(method, path.replace('/api/', '/api/v1/'), { headers: bearer(MASTER) })).status)]).toEqual([method, path, false]);
  for (const headers of [{}, bearer('a-guess')]) for (const [method, path] of CLOSED) expect(shut((await kit.ask(method, path, { headers })).status)).toBe(true);
  expect((await kit.ask('GET', '/api/zz-run/list', { headers: bearer(MASTER) })).status).toBe(200);
  expect((await kit.ask('GET', '/api/zz-run/list', { headers: bearer(API) })).status).toBe(200);
});

test('a wrong method on a closed route: the master token learns the right one', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: API });
  const res = await kit.ask('DELETE', '/api/zz-run/now', { headers: bearer(MASTER) });
  expect([res.status, res.headers.get('allow')]).toEqual([405, 'POST']);
  expect((await kit.ask('DELETE', '/api/zz-run/now')).status).toBe(401);
});

test('ARRA_API_TOKEN is still no admin credential', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: API });
  for (const [method, path] of CLOSED) expect(shut((await kit.ask(method, path, { headers: bearer(API) })).status)).toBe(true);
  expect(kit.ran()).toBe(0);
});

test('the stdio proxy with both reads a session, and sends the other one where no owner is asked for', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: API });
  const sent: Array<string | null> = [];
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { sent.push(req.headers.get('authorization')); return kit.ask(req.method, new URL(req.url).pathname, { headers: req.headers }); } });
  const read = await proxyToolCall(`http://127.0.0.1:${server.port}`, 'oracle_session_get', { sessionId: 'abc' });
  expect([read?.isError, read?.content[0]?.text]).toEqual([undefined, expect.stringContaining('zz-sessions')]);
  await proxyToolCall(`http://127.0.0.1:${server.port}`, 'oracle_stats', {});
  await proxyToolCall(`http://zz-elsewhere.localhost:${server.port}`, 'oracle_session_get', { sessionId: 'abc' });
  expect(sent).toEqual([MASTER, API, API].map((token) => `Bearer ${token}`));
});

for (const layer of ['ARRA_API_TOKEN', 'ARRA_API_KEY']) test(`the stdio proxy with ${layer} beside it: core's own reads of /api/arra get that one, its writes the master token, and both answer`, async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER, [layer]: API });
  const sent: Array<string | null> = [];
  const seen: number[] = [];
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async (req) => {
    sent.push(req.headers.get('authorization'));
    const res = await kit.askServer(req.method, new URL(req.url).pathname, { headers: req.headers, ...(req.method === 'POST' && { body: await req.text() }) });
    seen.push(res.status);
    return res;
  } });
  for (const [tool, args] of [['oracle_status', {}], ['oracle_vault', { action: 'list' }], ['oracle_hub', { action: 'status' }]] as const) await proxyToolCall(`http://127.0.0.1:${server.port}`, tool, args);
  expect(sent).toEqual([API, MASTER, MASTER].map((token) => `Bearer ${token}`));
  expect(seen.filter(shut)).toEqual([]);
});
