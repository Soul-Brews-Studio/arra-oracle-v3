/**
 * Which memory an agent gets. `arra mcp <folder>` serves the arra that lives there and no other, whatever the shell of the agent says; the line that a person
 * is given to type names ~/arra. Where none lives in a folder it says so and makes none.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const server = standInServer(), here = ownArra('agent-folder', { liveServer: server.url }), project = path.join(here.home, 'project');
afterAll(server.stop);
beforeAll(async () => {
  await here.arra(['remember', 'The kiln fires on Friday.']);
  here.put('project/ψ/memory/learnings/deploy.md', '# Deploy\n\nRoll back first, ask why later.\n');
  await here.arra(['init', project]);
  server.asked();
});

test('the own one, also when the shell of the agent names a server and another data folder', async () => {
  const env = { ORACLE_HTTP_URL: server.url, ORACLE_API: server.url, ORACLE_DATA_DIR: path.join(here.home, 'elsewhere') };
  const agent = await agentOf(here, ['~/arra'], { env, cwd: project });
  expect((await agent.call('ask', { question: 'when does the kiln fire' })).text).toContain('The kiln fires on Friday.');
  expect(await agent.end()).toBe(0);
  expect(server.asked()).toEqual([]);
  expect(fs.existsSync(path.join(here.home, 'elsewhere'))).toBe(false);
});

test('the one that arra init made in a project, with the tools it always had', async () => {
  const agent = await agentOf(here, ['project/']);
  expect((await agent.tools()).map((tool) => tool.name)).toContain('oracle_search');
  expect((await agent.call('oracle_search', { query: 'roll back' })).text).toContain('Roll back first');
  expect((await agent.call('oracle_search', { query: 'kiln' })).text).not.toContain('Friday');
  await agent.end();
});

test('a folder without an arra is refused with the line for the own one, and nothing is made in it', async () => {
  here.put('notes/a.md', 'x\n');
  const { code, out, err } = await here.arra(['mcp', path.join(here.home, 'notes')]);
  expect([code, out, err]).toEqual([1, '', 'No arra lives in ~/notes. Yours: arra mcp ~/arra\n']);
  expect(fs.readdirSync(path.join(here.home, 'notes'))).toEqual(['a.md']);
});

test('what is no option and no folder is refused as before', async () => {
  const { code, out, err } = await here.arra(['mcp', '--bogus']);
  expect(err).toBe('unknown mcp option: --bogus\n');
  expect(out).toMatch(/Usage: arra-cli mcp \[--read-only\].* \[<folder>\]/);
  expect(code).toBe(1);
});

test('its line may be the first that is typed: the arra is made then, and a person has the same one', async () => {
  const fresh = ownArra('agent-first'), agent = await agentOf(fresh, [fresh.root]);
  await agent.call('remember', { text: 'The kiln fires on Friday.' });
  await agent.end();
  expect((await fresh.arra(['when does the kiln fire'])).out).toContain('The kiln fires on Friday.');
  const plain = await agentOf(fresh); // where there is no other arra, plain `arra mcp` is the own one
  expect((await plain.call('ask', { question: 'kiln' })).text).toContain('The kiln fires on Friday.');
  await plain.end();
  expect(fresh.refused()).toEqual(['/api/v1/ping']); // the one look, when it was made
});
