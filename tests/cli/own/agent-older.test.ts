/** Plain `arra mcp` on a machine that has an arra already goes on meaning that one, however it is named. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asAgent } from '@tests/_support/agent-kit.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const live = standInServer(), named = standInServer(), here = ownArra('agent-older', { liveServer: live.url });
afterAll(() => { live.stop(); named.stop(); });
beforeAll(async () => {
  await here.arra(['remember', 'The kiln fires on Friday.']);
  live.asked();
});

const calls: Array<[string, object]> = [['oracle_learn', { pattern: 'The gate code is 4471.' }], ['oracle_search', { query: 'spare key', limit: 2 }]];

test.each(['ORACLE_HTTP_URL', 'ORACLE_API', 'NEO_ARRA_API'])('the server in %s is asked for what it was always asked', async (name) => {
  const { answers } = await asAgent(here.start(['mcp'], { env: { [name]: named.url } }), calls);
  expect(answers[1]).toContain('The spare key is with Auntie Muai.');
  expect(named.asked()).toEqual([
    'GET named/api/plugins/catalog [x-arra-client: mcp]', 'GET named/api/tiers [x-arra-client: mcp]',
    'POST named/api/learn [content-type: application/json; x-arra-client: mcp] {"pattern":"The gate code is 4471."}',
    'GET named/api/search?q=spare+key&limit=2 [x-arra-client: mcp]',
  ]);
  expect(live.asked()).toEqual([]);
});

test('without a name it keeps its notes in the older data folder, and the own arra gets none of them', async () => {
  const told = fs.readdirSync(here.root);
  const { answers } = await asAgent(here.start(['mcp']), [['oracle_learn', { pattern: 'The gate code is 4471.' }]]);
  expect(answers[0]).toContain(path.join(here.home, '.arra-oracle-v2'));
  expect((await here.arra(['what is the gate code'])).out).not.toContain('4471');
  expect(fs.readdirSync(here.root)).toEqual(told);
  expect(live.asked()).toEqual([]);
});
