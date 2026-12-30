// The arra command tools send this process's own token for the person at the command line only: an HTTP or an MCP caller goes out as nobody.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import handler, { arraCli, arraHttpRoute } from '@/plugins/arra/index.ts';
import mawHandler from '@tools/maw-plugin/index.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

let upstream: ReturnType<typeof Bun.serve>;
let seen: Array<string | null>;
let undo = () => {};
beforeEach(() => {
  seen = [];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { seen.push(req.headers.get('authorization')); return Response.json({ source: 'x', config: { collections: {} }, results: [] }); } });
  undo = setEnv({ ORACLE_API: `http://127.0.0.1:${upstream.port}`, ORACLE_MCP_HTTP_TOKEN: 'zz-master', ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined });
});
afterEach(() => { undo(); upstream.stop(true); });

const ctx = (source: 'api' | 'mcp' | 'cli') => ({ source, plugin: 'arra', args: ['vector-config', 'list', '--json'] });

test('vector-config over HTTP and MCP carries no token; on the command line it does', async () => {
  await arraHttpRoute(ctx('api'));
  await handler(ctx('mcp'));
  await arraCli(ctx('api')); // whichever function is asked, the caller decides
  expect(seen).toEqual([null, null, null]);
  await Promise.all([handler(ctx('cli')), arraHttpRoute(ctx('api'))]); // side by side: one does not lend to the other
  expect(seen.slice(3).sort()).toEqual(['Bearer zz-master', null].sort());
});

test('the same in the maw plugin, for a read, a write and vector-config', async () => {
  const run = (source: string, ...args: string[]) => mawHandler({ source, args });
  for (const source of ['api', 'mcp', undefined as never]) await run(source, 'search', 'zz');
  await run('api', 'learn', 'zz made up');
  await run('api', 'vector-config', 'list');
  expect(seen.length).toBeGreaterThanOrEqual(5);
  expect(seen.filter(Boolean)).toEqual([]);
  await run('cli', 'search', 'zz');
  expect(seen.at(-1)).toBe('Bearer zz-master');
});

test('nor does the process that a guest\'s command starts get it', async () => {
  const root = tempDir('zz-cli-');
  mkdirSync(`${root}/cli/src`, { recursive: true });
  writeFileSync(`${root}/.env`, 'ORACLE_MCP_HTTP_TOKEN=zz-from-file\n');
  writeFileSync(`${root}/cli/src/cli.ts`, "console.log(`token:${process.env.ORACLE_MCP_HTTP_TOKEN || 'none'}`);");
  const undoRoot = setEnv({ ORACLE_ROOT: root });
  try {
    expect((await mawHandler({ source: 'api', args: ['config', 'show'] })).output).toBe('token:none');
    expect((await mawHandler({ source: 'cli', args: ['config', 'show'] })).output).toBe('token:zz-master');
  } finally { undoRoot(); }
});
