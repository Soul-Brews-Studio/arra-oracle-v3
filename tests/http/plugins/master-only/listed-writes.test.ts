// The writes for the owner: what opens a file the body names, writes skill folders, or starts, stops and feeds a background worker takes the master
// token, by method and path, whichever plugin declares it and by every name it has.
import { afterEach, expect, test } from 'bun:test';
import { isMasterOnly } from '@/plugins/master-only.ts';
import { LISTED, LISTED_GETS, LISTED_READS, MASTER, SERVER_ALIASES, VECTOR_SERVERS, bearer, masterKit } from './kit.ts';

let kit: Awaited<ReturnType<typeof masterKit>> | undefined;
afterEach(() => { kit?.close(); kit = undefined; });
const statusOf = async (method: string, path: string, headers: Record<string, string> = {}) => [method, path, (await kit!.ask(method, path, { headers })).status];

test('refused without the master token, run with it', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER });
  for (const [method, path] of [...LISTED, ...SERVER_ALIASES, ...VECTOR_SERVERS]) {
    expect(await statusOf(method, path)).toEqual([method, path, 401]);
    expect(await statusOf(method, path, bearer('a-guess'))).toEqual([method, path, 403]);
  }
  expect(kit.ran()).toBe(0);
  for (const [method, path] of LISTED) expect(await statusOf(method, path, bearer(MASTER))).toEqual([method, path, 200]);
  expect(kit.ran()).toBe(LISTED.length);
});

test('no master token on the server: closed', async () => {
  kit = await masterKit();
  for (const [method, path] of [...LISTED, ...SERVER_ALIASES, ...VECTOR_SERVERS]) expect(await statusOf(method, path)).toEqual([method, path, 401]);
});

test('the versioned address is the same route', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER });
  for (const [method, path] of LISTED) expect([path, (await kit.askServer(method, path.replace('/api/', '/api/v1/'))).status]).toEqual([path, 401]);
  expect(kit.ran()).toBe(0);
});

test('the reads beside some of them are closed too', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER });
  const adds = '/api/plugins/skills/sources?op=add&path=/tmp/zz-made-up';
  for (const [method, path] of [...LISTED_GETS, ['GET', adds], ['HEAD', adds]]) {
    expect(await statusOf(method!, path!)).toEqual([method, path, 401]);
    expect(await statusOf(method!, path!, bearer('a-guess'))).toEqual([method, path, 403]);
  }
  expect(kit.ran()).toBe(0);
  expect(await statusOf('GET', adds, bearer(MASTER))).toEqual(['GET', adds, 200]);
});

test('the reads beside them stay open', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER });
  for (const [method, path] of LISTED_READS) expect(await statusOf(method, path)).toEqual([method, path, 200]);
});

test('a wider route that could answer a listed one is closed with it; a neighbour is not', () => {
  for (const path of ['/api/watcher/:action', '/api/watcher/*', '/api/watcher*', '/api/:any/start', '/API/Watcher/Start', '/api/watcher/start/', '/api/plugins/skills/:what', '/api/*']) {
    expect([path, isMasterOnly('zz-fork', 'POST', path)]).toEqual([path, true]);
  }
  for (const path of ['/api/lens*', '/api/export/:id', '/api/export/documents/:collection', '/api/export*', '/api/:any/sessions', '/api/*']) expect([path, isMasterOnly('zz-fork', 'GET', path)]).toEqual([path, true]);
  for (const path of ['/api/watcher', '/api/watchers/start', '/api/memory/worker', '/api/exports', '/api/plugins/skillset/add', '/api/plugins/zz-fork/server/*']) {
    expect([path, isMasterOnly('zz-fork', 'POST', path)]).toEqual([path, false]);
  }
  expect(isMasterOnly('zz-fork', 'GET', '/api/watcher/:action')).toBe(true); // it would answer /api/watcher/status
  expect(isMasterOnly('zz-fork', 'GET', '/api/watcher/start')).toBe(false);
});
