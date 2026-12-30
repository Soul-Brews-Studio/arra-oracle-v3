// arra-cli's apiFetch attaches the master token as Bearer (ORACLE_MCP_HTTP_TOKEN, ARRA_API_TOKEN or ARRA_API_KEY), so `arra-cli vector ...`
// and `reindex --repo-root` still work against a server with the store-admin gate (#3383). A caller's own Authorization is never replaced.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { askCommand } from '../../../cli/src/commands/ask.ts';
import { apiFetch } from '../../../cli/src/lib/api.ts';

const KEYS = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_MCP_HTTP_TOKEN', 'ORACLE_API'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let upstream: ReturnType<typeof Bun.serve>;
let auth: string | null;
beforeEach(() => {
  auth = 'unset';
  for (const k of KEYS) delete process.env[k];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { auth = req.headers.get('authorization'); return Response.json({}); } });
  process.env.ORACLE_API = `http://127.0.0.1:${upstream.port}`;
});
afterEach(() => {
  upstream.stop(true);
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

test('ORACLE_MCP_HTTP_TOKEN rides as Bearer', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  await apiFetch('/api/vector/config');
  expect(auth).toBe('Bearer mcp-master');
});

test('both set: ARRA_API_TOKEN, and ORACLE_MCP_HTTP_TOKEN where the server asks for its owner', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  process.env.ARRA_API_TOKEN = 'api-token';
  await apiFetch('/api/learn', { method: 'POST', body: '{}' });
  expect(auth).toBe('Bearer api-token');
  await apiFetch('/api/vector/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  expect(auth).toBe('Bearer mcp-master');
});

test('a caller-set Authorization is kept', async () => {
  process.env.ARRA_API_TOKEN = 'api-token';
  await apiFetch('/x', { headers: { Authorization: 'Bearer mine' } });
  expect(auth).toBe('Bearer mine');
});

test('no token configured: no Authorization header', async () => {
  await apiFetch('/x');
  expect(auth).toBeNull();
});

for (const layer of ['ARRA_API_TOKEN', 'ARRA_API_KEY'] as const) test(`ask is for the owner only: ORACLE_MCP_HTTP_TOKEN goes first there, with ${layer} beside it`, async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  process.env[layer] = 'api-token';
  await askCommand(['what is made up?', '--json']);
  expect(auth).toBe('Bearer mcp-master');
  delete process.env.ORACLE_MCP_HTTP_TOKEN;
  await askCommand(['what is made up?', '--json']);
  expect(auth).toBe('Bearer api-token');
});
