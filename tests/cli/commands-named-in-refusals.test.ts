// A refusal of the server names the arra-cli command that sends the master token for that route (src/server/token-ways.ts). Every one is run here against
// a server that only writes down what it is asked: the command exists, asks that route, and its Bearer is ORACLE_MCP_HTTP_TOKEN beside another token.
import { afterAll, expect, test } from 'bun:test';
import { routeName, wayOf } from '@/server/token-ways.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { scanRoutes } from '../../scripts/gen-routes.ts';
import { runCli } from './_run.ts';

const asked: Array<[name: string, bearer: string | null]> = [], SAID = 'made-up sentence of the server';
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => {
  if (request.method === 'GET' && !request.url.includes('/discover')) return Response.json({ indexes: [], config: { collections: {} } });
  asked.push([routeName(request), request.headers.get('authorization')]);
  return Response.json({ error: SAID }, { status: 403 });
} });
afterAll(() => server.stop(true));
const env = { HOME: tempDir('zz-ways-'), ORACLE_API: `http://127.0.0.1:${server.port}`, ORACLE_MCP_HTTP_TOKEN: 'made-up-mcp', ARRA_API_TOKEN: 'made-up-api', ARRA_API_KEY: '' };

/** The rest of the line, for one route each command is named for. */
const LINES: Record<string, [route: string, more: string[]]> = {
  reindex: ['POST indexer/reindex', ['--no-wait']], 'vault sync': ['POST vault/sync', []], 'menu gist-url': ['POST menu/source', ['https://gist.github.com/zz/abc']], 'menu gist-clear': ['DELETE menu/source', []], 'menu gist-reload': ['POST menu/reload', []],
  'plugin index': ['DELETE plugins/indexes/zz', ['rm', 'zz']], snapshot: ['POST arra/snapshot/create', ['create']], sync: ['POST arra/sync', []], share: ['POST arra/share', ['--text', 'zz']], join: ['POST arra/join', ['http://zz.example.test', '--code', 'zz']],
  hub: ['POST arra/hub/invite', ['invite']], 'hubs --leave': ['POST arra/hubs/leave', ['zz']], retire: ['POST arra/retire', ['zz', '--successor', 'zy', '--why', 'zz']], discover: ['GET arra/discover', []],
  'vector embedders': ['DELETE vector/embedders/zz', ['rm', 'zz']], 'vector-config': ['POST vector/config/zz/primary', ['set-primary', 'zz']],
};

test('every command a refusal names has a line here', () => {
  const names = scanRoutes().routes.filter((r) => r.method !== 'WS').map((r) => routeName(new Request(`http://localhost${r.path.replace(/:\w+\??/g, 'zz')}`, { method: r.method })));
  expect([...new Set(names.flatMap((name) => wayOf(name).cli ?? []))].sort()).toEqual(Object.keys(LINES).sort());
});

for (const [command, [route, more]] of Object.entries(LINES)) test(`arra-cli ${command}: asks ${route} with the master token, and prints what the server says`, async () => {
  expect(wayOf(route).cli).toBe(command);
  asked.length = 0;
  const got = await runCli([...command.split(' '), ...more], env);
  expect([asked, got.code === 0]).toEqual([[[route, 'Bearer made-up-mcp']], false]);
  expect(got.stdout + got.stderr).toContain(SAID);
}, 30_000);
