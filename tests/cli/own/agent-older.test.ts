/** Plain `arra mcp` on a machine that has an arra already goes on meaning that one, with all its tools, however it is named. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const live = standInServer(), named = standInServer(), here = ownArra('agent-older', { liveServer: live.url }), alone = ownArra('agent-older-alone');
afterAll(() => { live.stop(); named.stop(); });
beforeAll(async () => {
  for (const one of [here, alone]) await one.arra(['remember', 'The kiln fires on Friday.']);
  live.asked();
});

const SERVERS = ['ORACLE_HTTP_URL', 'ORACLE_API', 'NEO_ARRA_API'].flatMap((name) => [[name, 'beside another arra', here], [name, 'without another one', alone]] as const);
test.each(SERVERS)('the server in %s is asked for what it was always asked, %s', async (name, _where, home) => {
  const agent = await agentOf(home, [], { env: { [name]: named.url } });
  expect((await agent.tools()).length).toBeGreaterThan(40);
  await agent.call('oracle_learn', { pattern: 'The gate code is 4471.' });
  expect((await agent.call('oracle_search', { query: 'spare key', limit: 2 })).text).toContain('The spare key is with Auntie Muai.');
  expect(await agent.end()).toBe(0);
  expect(named.asked()).toEqual([
    'GET named/api/plugins/catalog [x-arra-client: mcp]', 'GET named/api/tiers [x-arra-client: mcp]',
    'POST named/api/learn [content-type: application/json; x-arra-client: mcp] {"pattern":"The gate code is 4471."}',
    'GET named/api/search?q=spare+key&limit=2 [x-arra-client: mcp]',
  ]);
  expect(live.asked()).toEqual([]);
});

test('without a name it keeps its notes in the older data folder, and the own arra gets none of them', async () => {
  const told = fs.readdirSync(here.root), agent = await agentOf(here);
  expect((await agent.call('oracle_learn', { pattern: 'The gate code is 4471.' })).text).toContain(path.join(here.home, '.arra-oracle-v2'));
  await agent.end();
  expect((await here.arra(['what is the gate code'])).out).not.toContain('4471');
  expect(fs.readdirSync(here.root)).toEqual(told);
  expect(live.asked()).toEqual([]);
});
