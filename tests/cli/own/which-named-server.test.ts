/** A server that is named goes on being the one that is asked, wherever it is named, and nobody else is: an own arra beside it changes nothing. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import path from 'node:path';
import { ownArra, type Options } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const live = standInServer(), team = standInServer(), here = ownArra('named-server', { liveServer: live.url });
afterAll(() => { live.stop(); team.stop(); });

const targets = (more: object = {}) => JSON.stringify({ targets: { team: team.url }, ...more });
beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The wifi at the beach house is called BaanTalay.\n');
  await here.arra(['~/notes']);
  live.asked();
  here.put('project/.arra/config.json', targets({ default: 'team' }));
  here.put('project/deep/down/readme.txt', 'x\n');
  here.put('other/.arra/config.json', targets());
});

const SEARCH = 'GET named/api/search?q=key&limit=10&offset=0&type=all', LIST = 'GET named/api/list?type=all&limit=20', STATUS = 'GET named/api/arra/status';
async function asks(words: string, options: Options = {}): Promise<string[]> {
  const { code, out } = await here.arra(words.split(' '), options);
  expect([code, out.includes('BaanTalay')]).toEqual([0, false]);
  return team.asked();
}

describe('the server that is named', () => {
  test.each(['ORACLE_API', 'NEO_ARRA_API'])('in %s', async (name) => {
    const env = { [name]: team.url };
    expect([await asks('search key', { env }), await asks('list', { env }), await asks('status', { env })]).toEqual([[SEARCH], [LIST], [STATUS]]);
    expect(live.asked()).toEqual([]);
  });

  test('in the .arra/config.json of the project one stands in', async () => {
    const cwd = path.join(here.home, 'project/deep/down');
    expect([await asks('search key', { cwd }), await asks('list', { cwd }), await asks('status', { cwd })]).toEqual([[SEARCH], [LIST], [STATUS]]);
    expect(live.asked()).toEqual([]);
  });

  test('with --at, before the command or after it', async () => {
    const cwd = path.join(here.home, 'other');
    expect([await asks('--at team search key', { cwd }), await asks('list --at team', { cwd })]).toEqual([[SEARCH], [LIST]]);
    expect(live.asked()).toEqual([]);
  });

  test('as the default of the settings', async () => {
    here.put('.config/arra/config.json', targets({ default: 'team' }));
    expect([await asks('search key'), await asks('list'), await asks('status')]).toEqual([[SEARCH], [LIST], [STATUS]]);
    expect(live.asked()).toEqual([]);
  });
});

test('in the folder of the own arra a server is meant that is named for this command or by this shell, and not the usual one of the machine', async () => {
  const cwd = here.root;
  here.put('.config/arra/config.json', targets({ default: 'team' }));
  expect([await asks('list', { cwd, env: { ORACLE_API: team.url } }), await asks('list --at team', { cwd })]).toEqual([[LIST], [LIST]]);
  for (const env of [{ NEO_ARRA_API: team.url }, {}]) expect((await here.arra(['list'], { cwd, env })).out).toContain('BaanTalay');
  expect([...live.asked(), ...team.asked()]).toEqual([]);
});

test('a name nobody knows is said, and nobody is asked', async () => {
  const { code, out, err } = await here.arra(['--at', 'nobody', 'list']);
  expect(code).toBe(1);
  expect(out + err).toContain("Unknown ARRA target 'nobody'");
  expect([...live.asked(), ...team.asked()]).toEqual([]);
});

test('session list never looked at the settings, only at ORACLE_API', async () => {
  expect(await asks('session list', { env: { ORACLE_API: team.url } })).toEqual(['GET named/api/sessions']);
  expect(await asks('session list', { cwd: path.join(here.home, 'project'), env: { NEO_ARRA_API: team.url } })).toEqual([]);
  expect(live.asked()).toEqual(['GET localhost:47778/api/sessions']);
});
