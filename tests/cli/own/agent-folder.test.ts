/** `arra mcp <folder>` serves the arra that lives there and no other, whatever the shell of the agent says. Where none lives it says so and makes none. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asAgent } from '@tests/_support/agent-kit.ts';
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
  const { answers } = await asAgent(here.start(['mcp', '~/arra'], { env, cwd: project }), [['oracle_search', { query: 'kiln' }]]);
  expect(answers[0]).toContain('The kiln fires on Friday.');
  expect(server.asked()).toEqual([]);
  expect(fs.existsSync(path.join(here.home, 'elsewhere'))).toBe(false);
});

test('the one arra init made in a project', async () => {
  const { answers } = await asAgent(here.start(['mcp', 'project/']), [['oracle_search', { query: 'roll back' }], ['oracle_search', { query: 'kiln' }]]);
  expect(answers[0]).toContain('Roll back first');
  expect(answers[1]).not.toContain('Friday');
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
  expect(out).toContain('Usage: arra-cli mcp [--read-only] [<folder>]');
  expect(code).toBe(1);
});
