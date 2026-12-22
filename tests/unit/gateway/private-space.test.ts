// The gateway and a private space (#3436): a header naming one is never proxied, and while any space is private no route
// proxies /mcp at all (an MCP call can name its space in the tool arguments, which the gateway does not read).
import { afterAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { gatewayPlugin } from '@/gateway/index.ts';

const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_GATEWAY_HOT_RELOAD: '0' });
const realFetch = globalThis.fetch;
const sent: string[] = [];
globalThis.fetch = (async (input: unknown) => { sent.push(String(input)); return Response.json({ from: 'remote' }); }) as typeof fetch;
afterAll(() => { globalThis.fetch = realFetch; undo(); });

function gateway(...matches: string[]) {
  const dir = tempDir('gateway-private-');
  writeFileSync(join(dir, 'oracle-gateway.json'), JSON.stringify({
    services: { remote: { url: 'http://remote.example' } }, routes: matches.map((match) => ({ match, service: 'remote' })),
  }));
  return new Elysia().use(gatewayPlugin(dir))
    .get('/api/search', () => ({ from: 'local' }))
    .all('/mcp', () => ({ from: 'local' }), { parse: 'none' });
}

async function ask(app: ReturnType<typeof gateway>, path: string, space?: string, body?: unknown) {
  sent.length = 0;
  const res = await app.handle(new Request(`http://local${path}`, {
    method: body ? 'POST' : 'GET', headers: space ? { 'x-oracle-tenant': space } : {}, ...(body ? { body: JSON.stringify(body) } : {}),
  }));
  const from = await res.json().then((body) => (body as { from?: string }).from, () => undefined); // a 404 is not JSON
  return { from, sent: sent.length };
}

test('/api/search routed to a remote service: a private space stays local, another space is proxied', async () => {
  const app = gateway('/api/search');
  expect(await ask(app, '/api/search?q=kite', 'vault-a')).toEqual({ from: 'local', sent: 0 });
  expect(await ask(app, '/api/search?q=kite', 'library')).toEqual({ from: 'remote', sent: 1 });
});

const call = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'oracle_search', arguments: { query: 'kite', tenant: 'vault-a' } } };

test('a route that matches /mcp is off for /mcp while a space is private, whatever the pattern; its other paths still proxy', async () => {
  for (const match of ['/mcp', '/mcp*', '/**']) {
    const app = gateway(match);
    for (const path of ['/mcp', '/mcp/']) expect([match, path, await ask(app, path, undefined, call)]).toEqual([match, path, { from: 'local', sent: 0 }]);
  }
  // A misspelt /mcp is no route of the local server, but its call must not leave either.
  for (const path of ['//mcp', '/%6dcp', '/MCP', '/mcp%2Ftools']) expect([path, (await ask(gateway('/**'), path, undefined, call)).sent]).toEqual([path, 0]);
  expect(await ask(gateway('/**'), '/api/search?q=kite')).toEqual({ from: 'remote', sent: 1 });
});

test('with no private space, /mcp is proxied as the config says', async () => {
  const none = setEnv({ ORACLE_PRIVATE_SPACES: undefined });
  try { expect(await ask(gateway('/mcp'), '/mcp', undefined, call)).toEqual({ from: 'remote', sent: 1 }); }
  finally { none(); }
});
