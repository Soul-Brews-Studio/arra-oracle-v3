// vector-config CLI attaches the master token to a loopback base only (#3383).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { vectorConfigCli } from '@/plugins/arra/vector-config-cli.ts';

const KEYS = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_MCP_HTTP_TOKEN', 'ORACLE_API', 'NEO_ARRA_API'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let upstream: ReturnType<typeof Bun.serve>;
let auth: string | null;
beforeEach(() => {
  auth = 'unset';
  for (const k of KEYS) delete process.env[k];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { auth = req.headers.get('authorization'); return Response.json({ source: 'x', collections: [] }); } });
});
afterEach(() => {
  upstream.stop(true);
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

test('no token to a non-loopback base', async () => {
  process.env.ARRA_API_TOKEN = 'MASTER';
  process.env.ORACLE_API = `http://evil.localhost:${upstream.port}`;
  await vectorConfigCli(['list', '--json']);
  expect(auth).toBeNull();
});

test('token to a loopback base', async () => {
  process.env.ARRA_API_TOKEN = 'MASTER';
  process.env.ORACLE_API = `http://127.0.0.1:${upstream.port}`;
  await vectorConfigCli(['list', '--json']);
  expect(auth).toBe('Bearer MASTER');
});
