// The owner's clients against a started server: the arra command line, the MCP process in front of a server, and the tools of a process that holds the data itself.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { proxyToolCall } from '@/mcp/http-proxy.ts';
import { effects, sowHub } from '@tests/_support/arra-writes-kit.ts';
import { appHere, beforeTheServer, MASTER, root, rows, SETTINGS, sow } from '@tests/_support/file-owner-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { REPO_ROOT, startServer, type StartedServer } from '@tests/_support/started-server.ts';

const API = 'made-up-api-token';
const TOKENS = { ORACLE_MCP_HTTP_TOKEN: undefined, ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined };
const servers: Record<string, StartedServer> = {};
beforeAll(async () => {
  await beforeTheServer((sqlite) => sow(sqlite, [{ id: 'zz-note', file: 'ψ/memory/learnings/zz.md', by: 'indexer' }]));
  await appHere();
  sowHub();
  servers['one token'] = await startServer({ env: SETTINGS });
  servers['two tokens'] = await startServer({ env: { ...SETTINGS, ARRA_API_TOKEN: API } });
}, 60_000);
afterAll(async () => { for (const server of Object.values(servers)) await server.stop(); });

async function cli(server: string, env: Record<string, string | undefined>, ...args: string[]) {
  const proc = Bun.spawn(['bun', 'cli/src/cli.ts', ...args], { cwd: REPO_ROOT, env: { ...process.env, ...TOKENS, ORACLE_DB_PATH: SETTINGS.ORACLE_DB_PATH, ORACLE_API: servers[server]!.baseUrl, ...env }, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { code, said: out + err };
}
const invites = () => JSON.parse(effects().hubState).invites.length as number;

for (const [server, env] of [['one token', { ORACLE_MCP_HTTP_TOKEN: MASTER }], ['one token', { ARRA_API_TOKEN: MASTER }], ['two tokens', { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: API }]] as const) {
  test(`${server}, ${Object.keys(env).join(' and ')} in the environment: the command line and the MCP process make an invite`, async () => {
    const before = invites();
    const made = await cli(server, env, 'hub', 'invite', '--for', '1h');
    expect([made.code, made.said]).toEqual([0, expect.any(String)]);
    expect(invites()).toBe(before + 1);
    expect((await cli(server, env, 'hub', 'nodes')).code).toBe(0);
    const undo = setEnv({ ...TOKENS, ...env });
    try { expect((await proxyToolCall(servers[server]!.baseUrl, 'oracle_hub', { action: 'invite', for: '1h' }))?.isError).toBeUndefined(); } finally { undo(); }
    expect(invites()).toBe(before + 2);
  }, 60_000);
}

test('no token in the environment: the write is refused and names the variable, the reads answer', async () => {
  const before = invites();
  const refused = await cli('one token', {}, 'hub', 'invite', '--for', '1h');
  expect([refused.code, refused.said.includes('ORACLE_MCP_HTTP_TOKEN')]).toEqual([1, true]);
  expect((await cli('one token', {}, 'hub', 'nodes')).code).toBe(0);
  const undo = setEnv(TOKENS);
  try {
    const answer = await proxyToolCall(servers['one token']!.baseUrl, 'oracle_hub', { action: 'invite', for: '1h' });
    expect([answer?.isError, answer?.content[0]?.text.includes('ORACLE_MCP_HTTP_TOKEN')]).toEqual([true, true]);
    for (const [tool, args] of [['oracle_status', {}], ['oracle_vault', { action: 'search', q: 'zz' }], ['oracle_hub', { action: 'nodes' }]] as const) expect([tool, (await proxyToolCall(servers['one token']!.baseUrl, tool, args))?.isError]).toEqual([tool, undefined]);
  } finally { undo(); }
  expect(invites()).toBe(before);
}, 60_000);

test('ARRA_API_TOKEN beside a master token is no master token here', async () => {
  const before = invites();
  expect((await cli('two tokens', { ARRA_API_TOKEN: API }, 'hub', 'invite', '--for', '1h')).code).toBe(1);
  expect(invites()).toBe(before);
}, 60_000);

test('import-obsidian: with both tokens it replaces the text of a note, and without one it prints the whole reason', async () => {
  const dir = join(root, 'obsidian');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(join(dir, 'zz.md'), '---\narra_id: zz-note\narra_type: learning\n---\n# ZZ\n\nzz from obsidian\n');
  const run = (env: Record<string, string>) => cli('two tokens', env, 'import-obsidian', '--in', dir, '--all'), text = () => rows<{ content: string }>("SELECT content FROM oracle_fts WHERE id = 'zz-note'")[0]!.content;
  const refused = await cli('one token', {}, 'import-obsidian', '--in', dir, '--all');
  expect([refused.code, refused.said.includes('arra command line'), refused.said.includes('(or ARRA_API_TOKEN, ARRA_API_KEY)'), text().includes('from obsidian')]).toEqual([1, true, true, false]);
  expect([(await run({ ARRA_API_TOKEN: API })).code, text().includes('from obsidian')]).toEqual([1, false]);
  const made = await run({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: API });
  expect([made.code, made.said.includes('applied:    1'), text().includes('from obsidian')]).toEqual([0, true, true]);
}, 60_000);

test('the tools of the process that holds the data write without a header, and a client cannot ask the way they do', async () => {
  const { handleArraHub } = await import('@/tools/arra.ts');
  const { arraRoutes } = await import('@/routes/arra/index.ts');
  const before = invites();
  expect((await handleArraHub({ action: 'invite', for: '1h' })).isError).toBeUndefined();
  const same = new Request('http://arra.local/api/arra/hub', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', for: '1h' }) });
  expect((await arraRoutes.handle(same)).status).toBe(401);
  expect(invites()).toBe(before + 1);
});
