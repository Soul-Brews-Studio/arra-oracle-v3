/**
 * On a machine that has an arra already, with an own one beside it, every older command asks the server for exactly what it asked before. The requests here
 * were written down with the program of 24 Dec 2026, which knew nothing of an own arra.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const server = standInServer(), here = ownArra('older-commands', { liveServer: server.url }), AT = 'localhost:47778';
afterAll(server.stop);

beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The wifi at the beach house is called BaanTalay.\n');
  const { out } = await here.arra(['~/notes']);
  expect(out).toContain(`(This machine has another arra, at http://${AT}. It stays as it is, and so do the older commands.)`);
  expect(JSON.parse(fs.readFileSync(path.join(here.root, '.arra/arra.json'), 'utf8'))).toMatchObject({ apart: true });
  expect(server.asked()).toEqual([`GET ${AT}/api/v1/ping`]); // the one look
});

const COMMANDS: Array<[words: string, asked: string[]]> = [
  ['search key', [`GET ${AT}/api/search?q=key&limit=10&offset=0&type=all`]],
  ['search spare key --type learning --limit 3', [`GET ${AT}/api/search?q=spare+key&limit=3&offset=0&type=learning`]],
  ['find key', [`GET ${AT}/api/arra/search?q=key&limit=10`]],
  ['learn The gate code is 4471. --concepts door',
    [`POST ${AT}/api/learn [content-type: application/json] {"pattern":"The gate code is 4471.","concepts":["door"]}`]],
  ['list --limit 5', [`GET ${AT}/api/list?type=all&limit=5`]],
  ['status', [`GET ${AT}/api/arra/status`]],
  ['stats', [`GET ${AT}/api/stats`]],
  ['read learning_1', [`GET ${AT}/api/read?id=learning_1`]],
  ['health', [`GET ${AT}/api/health`]],
  ['ask where is the key --limit 3', [`POST ${AT}/api/ask [content-type: application/json] {"question":"where is the key","limit":3,"type":"all"}`]],
  ['server status', [`GET ${AT}/api/health`]],
  ['session list', [`GET ${AT}/api/sessions`]],
  ['menu list', [`GET ${AT}/api/menu`]],
  ['vector-config list', [`GET ${AT}/api/v1/vector/config`]],
  ['plugin search feed', [`GET ${AT}/api/plugins/available?q=feed`]],
  ['config show', []],
  ['doctor', [`GET ${AT}/api/health`, `GET ${AT}/api/plugins/catalog [x-arra-client: mcp]`, `GET ${AT}/api/tiers [x-arra-client: mcp]`]],
];

describe('an older command asks what it always asked', () => {
  test.each(COMMANDS)('arra %s', async (words, asked) => {
    const env = { ORACLE_MCP_AUTOSTART_HTTP: '0' }; // `doctor` tries the program of an agent, and that one may not start a server here
    const { code, out } = await here.arra(words.split(' '), { env });
    expect(server.asked().sort()).toEqual(asked);
    expect(out).not.toContain('BaanTalay');
    expect(code).toBe(0);
  });

  test('and in the folder of the own arra it is the own one that answers', async () => {
    const { out } = await here.arra(['list'], { cwd: here.root });
    expect(out).toContain('The wifi at the beach house is called BaanTalay.');
    expect(server.asked()).toEqual([]);
  });
});

test('arra serve and arra serve status look at the server and start none', async () => {
  const { port } = new URL(server.url), env = { ORACLE_PORT: port }; // the port of the stand-in, so that a fault here could not reach for the real one
  expect((await here.arra(['serve', 'status'], { env })).out).toBe(`Oracle server not running on http://localhost:${port}\n`); // no pid file: somebody else's
  expect(server.asked()).toEqual(['GET named/api/health']);
  expect((await here.arra(['serve'], { env })).out).toBe(`Oracle server start requested; check status at http://localhost:${port}\n`);
  expect(server.asked()).toEqual(['GET named/api/health', 'GET named/api/health']);
  expect(fs.existsSync(path.join(here.home, '.arra-oracle-v2/oracle-http.pid'))).toBe(false);
});
