// `arra vector config` (src/plugins/arra/vector-config-cli.ts) sends the master token as Bearer, so it passes the store-admin gate (#3383).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { vectorConfigCli } from '@/plugins/arra/vector-config-cli.ts';

const KEYS = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_MCP_HTTP_TOKEN', 'ORACLE_API'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let upstream: ReturnType<typeof Bun.serve>;
let auth: string | null;
beforeEach(() => {
  auth = 'unset';
  for (const k of KEYS) delete process.env[k];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { auth = req.headers.get('authorization'); return Response.json({ config: {}, embedders: [] }); } });
  process.env.ORACLE_API = `http://127.0.0.1:${upstream.port}`;
});
afterEach(() => {
  upstream.stop(true);
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

test('ORACLE_MCP_HTTP_TOKEN rides as Bearer', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  await vectorConfigCli(['list', '--json']);
  expect(auth).toBe('Bearer mcp-master');
});

test('ARRA_API_TOKEN wins', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'mcp-master';
  process.env.ARRA_API_TOKEN = 'api-token';
  await vectorConfigCli(['list', '--json']);
  expect(auth).toBe('Bearer api-token');
});

test('nothing set: no Authorization header', async () => {
  await vectorConfigCli(['list', '--json']);
  expect(auth).toBeNull();
});
