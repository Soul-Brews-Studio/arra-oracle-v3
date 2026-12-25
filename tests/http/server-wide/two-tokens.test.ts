// ORACLE_MCP_HTTP_TOKEN and ARRA_API_TOKEN, both set to two values, or one of them: the owner saves the menu, the tiers and a content type over the API,
// through arra-cli and through the stdio proxy. Real servers on a free port, made-up data.
import { afterAll, afterEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { proxyToolCall } from '@/mcp/http-proxy.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { startServer } from '@tests/_support/started-server.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { runCli } from '@tests/cli/_run.ts';
import { bearer } from './kit.ts';

const MCP = 'made-up-mcp', API = 'made-up-api', root = tempDir('zz-two-tokens-');
const stops: Array<() => Promise<unknown>> = [];
afterAll(async () => { for (const stop of stops) await stop(); });
let undo = () => {};
afterEach(() => undo());

const WRITES: Array<[method: string, path: string, body: object, tool: string, args: Record<string, unknown>]> = [
  ['POST', 'menu/nav', { layout: 'header' }, 'oracle_menu_set', { layout: 'sidebar' }], ['PUT', 'tiers', { human_move: true }, 'oracle_tier_set', { key: 'retro', label: 'ZZ' }],
  ['PUT', 'content-types/decision', { enabled: false }, 'oracle_type_set', { key: 'decision', enabled: true }],
];

for (const [name, tokens] of Object.entries({ both: [MCP, API], 'all three': [MCP, API, 'made-up-key'], 'only ORACLE_MCP_HTTP_TOKEN': [MCP, ''], 'only ARRA_API_TOKEN': ['', API] } as Record<string, [mcp: string, api: string, key?: string]>)) test(`${name}: the owner saves by every way`, async () => {
  const env = { ORACLE_MCP_HTTP_TOKEN: tokens[0], ARRA_API_TOKEN: tokens[1], ARRA_API_KEY: tokens[2] ?? '', ORACLE_TENANT_TOKENS: '', ORACLE_PRIVATE_SPACES: '' };
  const dir = join(root, name.replace(/ /g, '-'));
  const server = await startServer({ timeoutMs: 45_000, env: { ...env, ORACLE_DATA_DIR: dir, ORACLE_DB_PATH: join(dir, 'oracle.db'), ORACLE_REPO_ROOT: join(root, 'repo'), ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0' } });
  stops.push(() => server.stop());
  const master = tokens[0] || tokens[1];
  const send = async (method: string, path: string, token: string, body?: object) => { const res = await fetch(`${server.baseUrl}/api/v1/${path}`, { method, headers: { ...bearer(token), 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) }); return [res.status, await res.text()] as const; };
  for (const [method, path, body] of WRITES) {
    expect([path, (await send(method, path, master, body))[0]]).toEqual([path, 200]);
    if (name === 'both') expect([path, ...(await send(method, path, API, body))]).toEqual([path, 403, expect.stringContaining('ORACLE_MCP_HTTP_TOKEN is: send that one')]);
  }
  for (const token of [master, ...(tokens[1] && !tokens[2] ? [API] : [])]) expect((await send('GET', 'stats', token))[0]).toBe(200);

  const cli = await runCli(['menu', 'add', '--path', '/zz-cli', '--label', 'ZZ'], { ...env, HOME: join(root, 'home'), ORACLE_API: server.baseUrl });
  expect([cli.code, cli.stderr]).toEqual([0, expect.not.stringContaining('HTTP')]);

  undo = setEnv(env);
  for (const [, , , tool, args] of WRITES) { const got = await proxyToolCall(server.baseUrl, tool, args); expect([tool, got?.isError ?? false, got?.content[0]?.text]).toEqual([tool, false, expect.any(String)]); }
  expect((await proxyToolCall(server.baseUrl, 'oracle_stats', {}))?.isError ?? false).toBe(false); // a route that is not the owner's
  expect((await runCli(['menu', 'list'], { ...env, HOME: join(root, 'home'), ORACLE_API: server.baseUrl })).code).toBe(0);
  expect(JSON.parse((await send('GET', 'menu/layout', master))[1])).toMatchObject({ source: 'set' });
}, 90_000);
