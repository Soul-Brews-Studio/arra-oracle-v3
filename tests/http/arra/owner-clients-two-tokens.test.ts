// A server with two different tokens, and every owner's route the shipped clients ask: arra-cli, its import-obsidian, both maw plugins, the MCP process in front of a server.
// The client holds both tokens, only the master token, or only the other one. A relay before the started server notes which token came and what was answered.
import { afterAll, afterEach, beforeAll, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { proxyToolCall } from '@/mcp/http-proxy.ts';
import { arraRoutes } from '@/routes/arra/index.ts';
import { mcpRestMapByName } from '@/tools/mcp-rest-map.ts';
import { COMMANDS, runArra } from '@tools/maw-plugin/index.ts';
import { runVectorConfigCommand } from '@tools/maw-plugin-arra/commands/vector-config.ts';
import { effects, sowHub } from '@tests/_support/arra-writes-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { beforeTheServer, MASTER, root, rows, SETTINGS, sow } from '@tests/_support/file-owner-kit.ts';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { runArraCommand } from '../../../cli/src/commands/arra/index.ts';
import importObsidian from '../../../cli/src/plugins/import-obsidian/index.ts';

const OTHER = 'made-up-other', notes = join(root, 'obsidian'), empty = join(root, 'empty'), snaps = join(root, 'snaps');
const servers: Record<string, StartedServer> = {};
let upstream = '', undo = () => {}, n = 0;
const seen: Array<{ route: string; sent: string | null; status: number }> = [];
const relay = Bun.serve({ port: 0, idleTimeout: 60, fetch: async (request) => {
  const { pathname, search } = new URL(request.url), method = request.method;
  const answer = await fetch(`${upstream}${pathname}${search}`, { method, headers: request.headers, body: method === 'GET' ? undefined : await request.arrayBuffer(), redirect: 'manual' });
  if (answer.status !== 308) seen.push({ route: `${method} ${pathname.replace('/v1/', '/')}`, sent: request.headers.get('authorization')?.replace('Bearer ', '') ?? null, status: answer.status });
  const location = answer.headers.get('location');
  return new Response(await answer.arrayBuffer(), { status: answer.status, headers: { 'content-type': answer.headers.get('content-type') ?? '', ...(location && { location }) } });
} });
const at = `http://127.0.0.1:${relay.port}`;

beforeAll(async () => {
  await beforeTheServer((sqlite) => sow(sqlite, [{ id: 'zz-note', file: 'ψ/memory/learnings/zz.md', by: 'indexer' }]));
  sowHub();
  for (const dir of [notes, empty, snaps]) fs.mkdirSync(dir, { recursive: true });
  for (const layer of ['ARRA_API_TOKEN', 'ARRA_API_KEY']) servers[layer] = await startServer({ env: { ...SETTINGS, [layer]: OTHER }, timeoutMs: 45_000 });
}, 100_000);
afterEach(() => { undo(); undo = () => {}; });
afterAll(async () => { for (const server of Object.values(servers)) await server.stop(); relay.stop(true); });

type Call = [name: string, run: () => Promise<unknown>];
const cli = (...args: string[]): Call => [`arra ${args.join(' ')}`, () => runArraCommand(args[0]!, args.slice(1))];
const maw = (...args: string[]): Call => [`maw arra ${args.join(' ')}`, () => runArra(args)];
const mawVector = (...args: string[]): Call => [`maw-plugin-arra vector-config ${args.join(' ')}`, () => runVectorConfigCommand(args).catch(() => {})];
const mcp = (tool: string, args: Record<string, unknown> = {}): Call => [`${tool} ${JSON.stringify(args)}`, () => proxyToolCall(at, tool, args)];
const obsidian = (id: string | null): Call => [`import-obsidian, ${id ? 'a note that is there' : 'a new one'}`, async () => {
  fs.writeFileSync(join(notes, 'zz.md'), `---\n${id ? `arra_id: ${id}\n` : ''}arra_type: learning\n---\n# ZZ\n\nzz text ${n++}\n`);
  return importObsidian({ args: ['--in', notes, '--all', '--create-new'] } as never);
}];

/** They take either token. */
const READS: Call[] = [cli('status'), cli('hub', 'nodes'), cli('hubs'), cli('find', 'zz'), cli('open', 'zz-note'), cli('snapshot', 'list'), cli('graph'), cli('ontology'), mcp('oracle_status'),
  ...['search', 'read', 'snapshot_list'].map((action) => mcp('oracle_vault', { action, q: 'zz', id: 'zz-note' })), ...['nodes', 'hubs'].map((action) => mcp('oracle_hub', { action }))];
/** They take the owner; discover asks other machines (none under test). */
const WRITES = (): Call[] => [
  cli('hub', 'invite', '--for', '1h'), cli('hub', 'revoke', 'zz-node'), cli('hubs', '--leave', 'zz-hub'), cli('join', 'http://127.0.0.1:9', '--code', 'ZZZZ-ZZZZ-ZZZZ'), cli('retire', `zz ${n++}`, '--successor', 'nothing', '--why', 'zz'),
  cli('discover', '--hosts', 'zz'), mcp('oracle_hub', { action: 'discover', hosts: 'zz' }), cli('share', '--text', `zz ${n++}`, '--vault', 'org'), cli('sync', '--vault', 'org'), cli('snapshot', 'create'), cli('snapshot', 'push', snaps), cli('snapshot', 'pull', snaps),
  mcp('oracle_vault', { action: 'share', text: `zz ${n++}`, vault: 'org' }), mcp('oracle_vault', { action: 'sync', vault: 'org' }), mcp('oracle_vault', { action: 'snapshot_create' }), mcp('oracle_vault', { action: 'snapshot_push', dest: 'hub:zz-hub' }), mcp('oracle_vault', { action: 'snapshot_pull', src: 'hub:zz-hub' }),
  mcp('oracle_hub', { action: 'invite', for: '1h' }), mcp('oracle_hub', { action: 'revoke', id: 'zz-node' }), mcp('oracle_hub', { action: 'leave', name: 'zz-hub' }), mcp('oracle_hub', { action: 'join', url: 'http://127.0.0.1:9', code: 'ZZZZ-ZZZZ-ZZZZ' }), mcp('oracle_hub', { action: 'retire', thing: `zz ${n++}`, successor: 'nothing', why: 'zz' }),
  obsidian('zz-note'),
];
/** A new note: everybody's own write, it takes either token. */
const NEW_NOTES: Call[] = [obsidian(null), maw('learn', 'zz learned'), maw('handoff', 'zz handed over'), mcp('oracle_learn', { pattern: 'zz learned over mcp' }), mcp('oracle_handoff', { content: 'zz' })];
/** The other routes of the server's owner these clients ask, with a name that is not there where the work itself is not meant. */
const ELSEWHERE: Call[] = [
  maw('index', '--path', empty), maw('scan', '--path', empty), maw('vector-index', '--model', 'zz-none'), maw('vector-stop'), maw('vault-sync', '--dry-run'), maw('verify', '--check', 'true'),
  ...[['set', 'zz-none', 'enabled', 'false'], ['add', 'zz-none', '--model', 'zz'], ['set-primary', 'zz-none'], ['test', 'zz-none'], ['remove', 'zz-none', '--yes'], ['reload']].flatMap((args) => [maw('vector-config', ...args), mawVector(...args)]),
  mcp('oracle_verify', { check: true }), mcp('oracle_menu_set', { layout: 'header' }), mcp('oracle_tools', { action: 'enable', tools: ['oracle_search'] }),
  mcp('oracle_vector_set', { collection: 'zz-none', enabled: false }), mcp('oracle_vector_test', { collection: 'zz-none' }), mcp('oracle_plugin_set', { name: 'zz-none', enabled: false }), mcp('oracle_plugin_switch', { enabled: false, names: ['zz-none'] }),
  mcp('oracle_plugin_install', {}), mcp('oracle_plugin_uninstall', {}), mcp('oracle_plugin_index', { action: 'zz' }), mcp('oracle_tier_set', { key: 'zz-none', label: 'ZZ' }), mcp('oracle_tier_move', { ids: ['zz-none'], tier: 'learning' }), mcp('oracle_tier_resolve', { dry_run: true }), mcp('oracle_type_set', { key: 'decision', enabled: true }),
];

const text = () => rows<{ content: string }>("SELECT content FROM oracle_fts WHERE id = 'zz-note'")[0]!.content;
const ran = new Set<string>();
/** What the server was asked, with which token, and what it answered; the client prints nothing. */
async function answers([name, run]: Call): Promise<typeof seen> {
  seen.length = 0;
  const quiet = [spyOn(console, 'log').mockImplementation(() => {}), spyOn(console, 'error').mockImplementation(() => {})];
  try { await run(); } finally { for (const spy of quiet) spy.mockRestore(); }
  expect([name, seen.length > 0]).toEqual([name, true]);
  for (const { route } of seen) ran.add(route);
  return [...seen];
}

for (const layer of ['ARRA_API_TOKEN', 'ARRA_API_KEY']) for (const [holds, env] of Object.entries({ 'both tokens': { ORACLE_MCP_HTTP_TOKEN: MASTER, [layer]: OTHER }, 'only the master token': { ORACLE_MCP_HTTP_TOKEN: MASTER }, 'only the other one': { [layer]: OTHER } })) {
  test(`${layer} beside the master token, the client holds ${holds}`, async () => {
    upstream = servers[layer]!.baseUrl;
    undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: '', ARRA_API_TOKEN: '', ARRA_API_KEY: '', ...env, ORACLE_API: at, ARRA_API: at });
    const owner = holds !== 'only the other one', closed = !owner && layer === 'ARRA_API_TOKEN'; // ARRA_API_KEY is a master token by itself
    sowHub();
    for (const call of READS) for (const { route, status } of await answers(call)) expect([call[0], route, status]).toEqual([call[0], route, 200]);
    for (const call of WRITES()) {
      sowHub();
      const before = JSON.stringify([effects(), text()]);
      for (const { route, sent, status } of await answers(call)) expect([call[0], route, sent, [401, 403].includes(status)]).toEqual([call[0], route, owner ? MASTER : OTHER, closed]);
      if (closed) expect([call[0], JSON.stringify([effects(), text()])]).toEqual([call[0], before]);
      if (call[0].startsWith('import-obsidian')) expect(text().includes(`zz text ${n - 1}`)).toBe(!closed);
    }
    for (const call of NEW_NOTES) for (const { route, status } of await answers(call)) expect([call[0], route, [401, 403].includes(status)]).toEqual([call[0], route, false]);
    for (const call of ELSEWHERE) for (const { route, sent, status } of await answers(call)) expect([call[0], route, sent, owner && [401, 403].includes(status)]).toEqual([call[0], route, owner ? MASTER : OTHER, false]);
  }, 90_000);
}

test('no owner route of these clients is left out above', async () => {
  const { ownerRoute } = await import('@/arra/loopback-base.ts');
  const shape = (route: string) => new RegExp(`^${route.replace(/:[^/]+/g, '[^/]+')}$`), asked = (route: string) => [...ran].some((one) => shape(route).test(one));
  const called = new Set([...READS, ...WRITES(), ...NEW_NOTES, ...ELSEWHERE].map(([name]) => name.split(' ')[0]));
  expect(arraRoutes.routes.filter(({ method, path }) => (method !== 'GET' || path.endsWith('/discover')) && !asked(`${method} ${path}`)).map(({ path }) => path)).toEqual([]);
  expect([...mcpRestMapByName.values()].filter((entry) => entry.remoteable && ownerRoute(entry.path, entry.method) && !called.has(entry.name)).map(({ name }) => name)).toEqual([]);
  const paths = Object.values(COMMANDS).flatMap(({ method, build }) => { try { return [`${method} ${build({ pos: ['1', '2'], flags: {} }).path}`]; } catch { return []; } });
  expect(paths.filter((route) => ownerRoute(route.split(' ')[1]!, route.split(' ')[0]) && !asked(route))).toEqual([]);
});
