/**
 * One look at the usual port, as long as there is no own arra: does another one answer on this machine? It gets nothing but that. Once there is an own one, no
 * word of it asks a server anything.
 */
import { expect, test } from 'bun:test';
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

test('a machine whose other arra can be seen is not asked at all', async () => {
  const here = ownArra('no-ping');
  here.put('.arra-oracle-v2/oracle.db', 'the index of somebody else\n');
  const { out } = await here.arra(['remember', 'The well is dry.']);
  expect(out).toContain('(This machine has another arra, in ~/.arra-oracle-v2. It stays as it is, and so do the older commands.)');
  expect(here.refused()).toEqual([]);
  expect(fs.readFileSync(path.join(here.home, '.arra-oracle-v2/oracle.db'), 'utf8')).toBe('the index of somebody else\n');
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
