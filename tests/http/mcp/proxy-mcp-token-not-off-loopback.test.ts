// The stdio proxy's new ORACLE_MCP_HTTP_TOKEN fallback goes to loopback only (#3383); ARRA_API_TOKEN keeps its old reach.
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
const sent = async () => { await proxyToolCall(`http://evil.localhost:${upstream.port}`, 'oracle_search', { query: 'x' }); return auth; };

test('ORACLE_MCP_HTTP_TOKEN is not sent to a non-loopback base', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  expect(await sent()).toBeNull();
});

test('ARRA_API_TOKEN still goes where the operator pointed the proxy (unchanged)', async () => {
  process.env.ARRA_API_TOKEN = 'api-token';
  expect(await sent()).toBe('Bearer api-token');
});
