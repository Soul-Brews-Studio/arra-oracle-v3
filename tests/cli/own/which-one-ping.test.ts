/**
 * One look at the usual port, as long as there is no own arra: does another one answer on this machine? It gets nothing but that. Once there is an own one, no
 * word of it asks a server anything.
 */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const LOOK = '/api/v1/ping';
const settings = (root: string) => JSON.parse(fs.readFileSync(path.join(root, '.arra/arra.json'), 'utf8')) as { apart?: boolean };

test('each word looks once until there is an own arra, and never after', async () => {
  const here = ownArra('one-ping');
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  for (const [words, looks] of [[['help'], 0], [['remember'], 0], [['pack', 'notes'], 0], [[], 1], [['where is the spare key'], 1], [['notes'], 1]] as const) {
    const before = here.refused().length;
    await here.arra([...words]);
    expect([words, here.refused().slice(before)]).toEqual([words, Array(looks).fill(LOOK)]);
  }
  const before = here.refused().length, lines = [[], ['where is the spare key'], ['remember', 'The well is dry.'], ['forget', 'that'], ['pack', 'notes'],
    ['again'], ['again', '--back'], ['notes'], ['forget', 'notes'], ['help'], ['serch'], ['no/such/folder/']];
  for (const words of lines) await here.arra(words);
  expect(here.refused()).toHaveLength(before);
}, 60_000);

test('nobody there means that the older commands are answered by the own arra, too', async () => {
  const here = ownArra('nobody-there'), { out } = await here.arra(['remember', 'The well is dry.']);
  expect(out).not.toContain('another arra');
  expect(settings(here.root).apart).toBeUndefined();
  expect((await here.arra(['list'])).out).toContain('The well is dry.');
  expect(here.refused()).toEqual([LOOK]);
});

/** Where nobody answers: that server is stopped just now. */
const STOPPED = 'http://127.0.0.1:1', AT = { targets: { team: STOPPED }, default: 'team' };
describe('a machine whose other arra can be seen is not asked at all:', () => {
  test.each<[what: string, where: string, file: string, env: Record<string, string>]>([
    ['the older data folder', 'in ~/.arra-oracle-v2', '.arra-oracle-v2/oracle.db', {}],
    ['a data folder that the shell names', 'in ~/work/arra', 'work/arra/oracle.db', { ORACLE_DATA_DIR: 'work/arra' }],
    ['an index that the shell names', 'in ~/work', 'work/my.db', { ORACLE_DB_PATH: 'work/my.db' }],
    ['the default server of the settings', `at ${STOPPED}`, '.config/arra/config.json', {}],
    ['a server that the shell names', `at ${STOPPED}`, 'nothing.txt', { NEO_ARRA_API: STOPPED }],
  ])('%s', async (what, where, file, names) => {
    const here = ownArra('no-ping'), text = JSON.stringify(AT), at = here.put(file, text);
    const env = Object.fromEntries(Object.entries(names).map(([name, value]) => [name, value.startsWith('work') ? path.join(here.home, value) : value]));
    const { out } = await here.arra(['remember', 'The well is dry.'], { env });
    expect([what, out]).toEqual([what, expect.stringContaining(`(This machine has another arra, ${where}. It stays as it is, and so do the older commands.)`)]);
    expect(settings(here.root).apart).toBe(true);
    expect(here.refused()).toEqual([]);
    expect(fs.readFileSync(at, 'utf8')).toBe(text);
  });
});

test('a proxy in the shell is not asked for a server on this machine, and its answer is not taken for one', async () => {
  const asked: string[] = [];
  const proxy = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => { asked.push(request.url); return new Response('no', { status: 403 }); } });
  const here = ownArra('proxy'), at = `http://127.0.0.1:${proxy.port}`, env = { HTTP_PROXY: at, http_proxy: at, NO_PROXY: '', no_proxy: '' };
  try {
    const control = Bun.spawn([process.execPath, '-e', 'await fetch("http://localhost:1/control")'], { env: here.environment(env) });
    await control.exited;
    expect(asked).toEqual(['http://localhost:1/control']); // without more a request to this machine goes there
    await here.arra(['remember', 'The well is dry.'], { env });
    expect(asked).toHaveLength(1);
    expect(settings(here.root).apart).toBeUndefined();
  } finally { await proxy.stop(true); }
});
