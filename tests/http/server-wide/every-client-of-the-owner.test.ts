// Which credential each client of the owner sends for a write that every space sees: the CLI, the stdio MCP process in front of the server, the
// stdio process with its own database, and /mcp. Real processes, a server on a free port, made-up data.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { REPO_ROOT, startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { runCli } from '@tests/cli/_run.ts';

const MASTER = 'made-up-master', root = tempDir('zz-server-wide-');
const base = (name: string) => ({ HOME: join(root, 'home'), ORACLE_DATA_DIR: join(root, name), ORACLE_DB_PATH: join(root, name, 'oracle.db'), ORACLE_REPO_ROOT: join(root, 'repo'), ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0', ORACLE_MCP_AUTOSTART_HTTP: '0',
  ARRA_API_TOKEN: '', ARRA_API_KEY: '', ORACLE_TENANT_TOKENS: '', ORACLE_PRIVATE_SPACES: '', ORACLE_HTTP_URL: '', ORACLE_API: '', NEO_ARRA_API: '' });
let server: StartedServer;
beforeAll(async () => { server = await startServer({ timeoutMs: 45_000, env: { ...base('server'), ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' } }); }, 60_000);
afterAll(async () => { await server?.stop(); });

const CALLS: Array<[tool: string, args: Record<string, unknown>]> = [
  ['oracle_menu_set', { layout: 'header' }], ['oracle_tier_set', { key: 'retro', label: 'ZZ' }], ['oracle_type_set', { key: 'decision', enabled: false }], ['oracle_tier_resolve', { dry_run: false }],
];
const VECTOR: typeof CALLS = [['oracle_vector_set', { embedderName: 'zz', embedderEndpoint: 'http://127.0.0.1:1' }], ['oracle_vector_test', { embedderName: 'zz' }]];
const layout = async () => (await (await fetch(`${server.baseUrl}/api/v1/menu/layout`)).json() as { source: string }).source;
const reset = () => fetch(`${server.baseUrl}/api/v1/menu/layout`, { method: 'POST', headers: { authorization: `Bearer ${MASTER}`, 'content-type': 'application/json' }, body: '{"reset":true}' });

async function withClient<T>(transport: ConstructorParameters<typeof StdioClientTransport>[0] | string, work: (say: (tool: string, args: Record<string, unknown>) => Promise<string>, names: string[]) => Promise<T>): Promise<T> {
  const client = new Client({ name: 'zz', version: '0' });
  await client.connect((typeof transport === 'string' ? new StreamableHTTPClientTransport(new URL(`${server.baseUrl}/mcp`), { requestInit: { headers: { authorization: `Bearer ${transport}`, origin: 'vscode-file://vscode-app' } } }) : new StdioClientTransport(transport)) as Parameters<Client['connect']>[0]);
  try {
    const names = (await client.listTools()).tools.map((t) => t.name);
    return await work(async (name, args) => { const r = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text: string }> }; return `${r.isError ? 'REFUSED ' : 'ok '}${r.content[0]?.text}`; }, names);
  } finally { await client.close(); }
}
const stdio = (env: Record<string, string>) => ({ command: 'bun', args: ['src/index.ts'], cwd: REPO_ROOT, stderr: 'ignore' as const, env: { ...process.env, ...base('own'), ORACLE_MCP_HTTP_TOKEN: '', ...env } as Record<string, string> });

test('/mcp: the master token writes; a member with a write token is refused, also for the two vector tools', async () => {
  await reset();
  const login = (who: string) => ({ 'tailscale-user-login': who, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' }); // Studio's Connect page
  const member = await (await fetch(`${server.baseUrl}/api/v1/connect/token`, { method: 'POST', headers: login('ann@acme.test'), body: '{}' })).json() as { token: string; id?: string };
  const { members } = await (await fetch(`${server.baseUrl}/api/v1/connect/members`, { headers: { authorization: `Bearer ${MASTER}` } })).json() as { members: Array<{ id: string }> };
  expect((await fetch(`${server.baseUrl}/api/v1/connect/members/${members[0]!.id}/scope`, { method: 'POST', headers: { authorization: `Bearer ${MASTER}`, 'content-type': 'application/json' }, body: '{"scope":"write"}' })).status).toBe(200);
  await withClient(member.token, async (say, names) => {
    for (const [tool, args] of [...CALLS, ...VECTOR]) expect([tool, (await say(tool, args)).slice(0, 8)]).toEqual([tool, 'REFUSED ']);
    expect(names.filter((name) => name.startsWith('oracle_vector_'))).not.toContain('oracle_vector_set');
  });
  expect(await layout()).toBe('default');
  await withClient(MASTER, async (say) => { for (const [tool, args] of CALLS) expect([tool, (await say(tool, args)).slice(0, 3)]).toEqual([tool, 'ok ']); });
  expect(await layout()).toBe('set');
}, 60_000);

test('stdio in front of the server: with the token in its environment it writes, without it the answer names the token', async () => {
  await reset();
  await withClient(stdio({ ORACLE_HTTP_URL: server.baseUrl }), async (say) => { for (const [tool, args] of CALLS) expect([tool, await say(tool, args)]).toEqual([tool, expect.stringMatching(/^REFUSED [\s\S]*Set ARRA_API_TOKEN/)]); });
  expect(await layout()).toBe('default');
  await withClient(stdio({ ORACLE_HTTP_URL: server.baseUrl, ORACLE_MCP_HTTP_TOKEN: MASTER }), async (say) => { for (const [tool, args] of CALLS) expect([tool, (await say(tool, args)).slice(0, 3)]).toEqual([tool, 'ok ']); });
  expect(await layout()).toBe('set');
}, 90_000);

test('stdio with its own database: the operator\'s own process, no token asked', async () => {
  await withClient(stdio({ ORACLE_HTTP_URL: 'embedded' }), async (say) => { for (const [tool, args] of CALLS) expect([tool, (await say(tool, args)).slice(0, 3)]).toEqual([tool, 'ok ']); });
}, 60_000);

test('the CLI: every menu command sends the token of its environment, and says why without one', async () => {
  const commands = [['menu', 'add', '--path', '/zz-cli', '--label', 'ZZ'], ['menu', 'remove', '/zz-cli'], ['menu', 'gist-clear'], ['menu', 'gist-reload'], ['menu', 'reset-all', '--yes']];
  const env: Record<string, string> = { ...base('own'), ORACLE_API: server.baseUrl };
  for (const command of commands) {
    const without = await runCli(command, { ...env, ORACLE_MCP_HTTP_TOKEN: '' });
    expect([command, without.code, without.stderr.includes('HTTP 401'), without.stderr.includes('master token')]).toEqual([command, 1, true, true]);
    const withToken = await runCli(command, { ...env, ORACLE_MCP_HTTP_TOKEN: MASTER });
    expect([command, withToken.code, withToken.stderr]).toEqual([command, 0, expect.any(String)]);
  }
}, 90_000);
