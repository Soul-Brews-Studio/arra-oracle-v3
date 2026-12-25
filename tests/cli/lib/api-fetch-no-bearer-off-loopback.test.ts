// apiFetch never sends the master token to a non-loopback base (#3383): the base can come from a repo-local .arra/config.json or --at.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { apiFetch } from '../../../cli/src/lib/api.ts';

const KEYS = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_MCP_HTTP_TOKEN', 'ORACLE_API'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let upstream: ReturnType<typeof Bun.serve>;
let auth: string | null;
beforeEach(() => {
  auth = 'unset';
  for (const k of KEYS) delete process.env[k];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { auth = req.headers.get('authorization'); return Response.json({}); } });
});
afterEach(() => {
  upstream.stop(true);
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

for (const key of ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_API_TOKEN', 'ARRA_API_KEY'] as const) {
  test(`${key} is not sent to evil.localhost (not a loopback literal)`, async () => {
    process.env[key] = 'MASTER-SECRET';
    process.env.ORACLE_API = `http://evil.localhost:${upstream.port}`;
    await apiFetch('/api/vector/config');
    expect(auth).toBeNull();
  });
}

test('still sent to localhost, and a caller-set Authorization is kept off loopback', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'MASTER-SECRET';
  process.env.ORACLE_API = `http://localhost:${upstream.port}`;
  await apiFetch('/x');
  expect(auth).toBe('Bearer MASTER-SECRET');
  process.env.ORACLE_API = `http://evil.localhost:${upstream.port}`;
  await apiFetch('/x', { headers: { Authorization: 'Bearer mine' } });
  expect(auth).toBe('Bearer mine');
});
