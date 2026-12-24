// The stdio MCP proxy sends the master token as Bearer: ARRA_API_TOKEN, else ARRA_API_KEY, else ORACLE_MCP_HTTP_TOKEN (#3383).
// Without the last one, a server configured with only ORACLE_MCP_HTTP_TOKEN refuses the proxy's vector_set (store-admin gate).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { proxyToolCall } from '@/mcp/http-proxy.ts';

const KEYS = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_MCP_HTTP_TOKEN'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let upstream: ReturnType<typeof Bun.serve>;
let auth: string | null;
beforeEach(() => {
  auth = 'unset';
  for (const k of KEYS) delete process.env[k];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { auth = req.headers.get('authorization'); return Response.json({ results: [], total: 0 }); } });
});
afterEach(() => {
  upstream.stop(true);
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});
const sent = async () => { await proxyToolCall(`http://127.0.0.1:${upstream.port}`, 'oracle_search', { query: 'x' }); return auth; };

test('only ORACLE_MCP_HTTP_TOKEN set: it is the Bearer', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  expect(await sent()).toBe('Bearer mcp-master');
});

test('ARRA_API_TOKEN still wins when both are set', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  process.env.ARRA_API_TOKEN = 'api-token';
  expect(await sent()).toBe('Bearer api-token');
});

test('ARRA_API_KEY beats ORACLE_MCP_HTTP_TOKEN', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  process.env.ARRA_API_KEY = 'api-key';
  expect(await sent()).toBe('Bearer api-key');
});

test('nothing set: no Authorization header', async () => {
  expect(await sent()).toBeNull();
});
