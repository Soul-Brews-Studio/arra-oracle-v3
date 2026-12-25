/**
 * Every line of open-routes.ts whose reason is "one space only" rests on core's check in front of the plugin: a private space named without
 * its own token never arrives, by whichever header it is named, and neither does the default space where that has a token. What does arrive
 * says in X-Oracle-Tenant which space core checked, for a plugin that reads the header itself (time-travel does).
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { ONE_SPACE, openWays } from '@/plugins/open-routes.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const ENTRY = `import { appendFileSync } from 'node:fs';
export const hit = (ctx) => { appendFileSync(process.env.ZZ_SPACES, JSON.stringify([ctx.request?.headers.get('x-oracle-tenant') || 'default', ctx.host.tenant.id()]) + '\\n'); return { ok: true, body: 'ran' }; };
`;
const lines = openWays().filter(({ why }) => why === ONE_SPACE);
const isRoute = (way: string) => way.includes(' ');
let ask: (path: string, init: RequestInit) => Promise<Response>;
let seen = () => [] as string[][];
let undo = () => {};
let session = '';

beforeAll(async () => {
  const root = tempDir('zz-spaces-'), file = join(root, 'seen.txt');
  undo = setEnv({ ZZ_SPACES: file, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: 'vault-a=made-up-a,default=made-up-d', ORACLE_TENANT_API_KEYS: 'acme=made-up-key', ORACLE_MCP_HTTP_TOKEN: 'made-up-master', ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ARRA_ADMIN_LOGINS: undefined });
  for (const plugin of new Set(lines.map((line) => line.plugin))) {
    const own = lines.filter((line) => line.plugin === plugin).map(({ way }) => way);
    pluginDir(root, plugin, {
      host: { needs: ['tenant'] },
      apiRoutes: own.filter(isRoute).map((way) => ({ path: way.split(' ')[1], methods: [way.split(' ')[0]], handler: 'hit' })),
      mcpTools: own.filter((way) => !isRoute(way)).map((name) => ({ name, description: 'made up', inputSchema: { type: 'object' }, handler: 'hit' })),
    }, ENTRY);
  }
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [root] }) });
  const through = wrapFetchChain((request) => app.fetch(request));
  ask = async (path, init) => through(new Request(`http://localhost${path}`, init));
  seen = () => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as string[]) : []);
  const opened = await mcp('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zz', version: '1' } }, { 'x-oracle-tenant-token': 'made-up-d' });
  session = opened.headers.get('mcp-session-id') ?? '';
});
afterAll(() => undo());

function call(way: string, headers: Record<string, string>): Promise<Response> {
  if (isRoute(way)) {
    const [method, path] = way.split(' ') as [string, string];
    return ask(path.replace('/api/', '/api/v1/').replace(/:\w+/g, '7'), { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'GET' ? {} : { body: '{}' }) });
  }
  return mcp('tools/call', { name: way, arguments: {} }, { 'mcp-session-id': session, ...headers });
}
const mcp = (method: string, params: object, headers: Record<string, string>) => ask('/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer made-up-master', ...headers } });
const refused = expect.stringMatching(/tenant token/);

const NAMES = ['x-oracle-tenant', 'x-tenant-id', 'x-org-id'];
for (const { plugin, way } of lines) {
  test(`${plugin}: ${way}`, async () => {
    const before = seen().length;
    for (const name of NAMES) for (const space of ['vault-a', 'VAULT-A', 'default']) for (const token of [{}, { 'x-oracle-tenant-token': 'a-guess' }]) {
      expect([name, space, await (await call(way, { [name]: space, ...token })).text()]).toEqual([name, space, refused]);
    }
    expect(await (await call(way, {})).text()).toEqual(refused); // no space named is the default one
    expect(seen()).toHaveLength(before);
    for (const name of NAMES) {
      const res = await call(way, { [name]: 'VAULT-A', 'x-oracle-tenant-token': 'made-up-a' });
      expect([name, res.status, await res.text()]).toEqual([name, 200, expect.stringContaining('ran')]);
      expect([name, seen().at(-1)]).toEqual([name, [isRoute(way) ? 'vault-a' : 'default', 'vault-a']]); // not 'default', whose token this caller does not have
    }
    if (isRoute(way)) for (const headers of [{ 'x-tenant-id': 'nobody' }, { 'x-api-key': 'made-up-key' }]) {
      const ran = seen().length;
      await call(way, headers as Record<string, string>);
      expect(seen().slice(ran).filter(([read, checked]) => read !== checked)).toEqual([]);
    }
  });
}
test('there are such lines', () => { expect(new Set(lines.map(({ plugin }) => plugin))).toEqual(new Set(['feed', 'forum', 'memory-tiers', 'schedule', 'time-travel'])); });
