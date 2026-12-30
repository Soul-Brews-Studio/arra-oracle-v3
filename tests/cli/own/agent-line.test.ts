/** The line for an agent on the page of `arra` is the right one for this machine: typed as it stands there, it leads to the arra of this person. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const server = standInServer();
afterAll(server.stop);
/** A `claude` that is found and does nothing. */
function withClaude(here: OwnArra): Record<string, string> {
  fs.chmodSync(here.put('bin/claude', '#!/bin/sh\n'), 0o755);
  return { PATH: `${path.join(here.home, 'bin')}:/usr/bin:/bin` };
}
const lineOf = (page: string) => page.split('\n').find((line) => line.startsWith('For '));

test('for Claude Code, and its words after the two dashes start the server', async () => {
  const here = ownArra('agent-line'), env = withClaude(here);
  await here.arra(['remember', 'The kiln fires on Friday.']);
  const line = lineOf((await here.arra([], { env })).out);
  expect(line).toBe('For Claude Code: claude mcp add --scope user arra -- arra mcp ~/arra');
  const agent = await agentOf(here, line!.split(' -- arra mcp ')[1]!.replace('~', here.home).split(' ')); // what the shell makes of it
  expect((await agent.call('ask', { question: 'kiln' })).text).toContain('The kiln fires on Friday.');
  await agent.end();
});

test('under a name of its own beside another arra, which may have the short one', async () => {
  const here = ownArra('agent-line-apart', { liveServer: server.url }), env = withClaude(here);
  await here.arra(['remember', 'The kiln fires on Friday.']);
  expect(lineOf((await here.arra([], { env })).out)).toBe('For Claude Code: claude mcp add --scope user my-arra -- arra mcp ~/arra');
  expect(lineOf((await here.arra(['help'], { env })).out)).toBe('For Claude Code: claude mcp add --scope user my-arra -- arra mcp ~/arra');
});

test('for any agent where there is no claude', async () => {
  const here = ownArra('agent-line-other');
  expect(lineOf((await here.arra(['help'], { env: { PATH: '/usr/bin:/bin' } })).out)).toBe('For an agent that speaks MCP: arra mcp ~/arra');
});
