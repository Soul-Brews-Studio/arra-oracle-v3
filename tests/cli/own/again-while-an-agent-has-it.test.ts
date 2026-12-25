/** An agent keeps `arra mcp` running all day, and with it the index open. `arra again` must be alone with it: what it says then is enough to get there. */
import { expect, test } from 'bun:test';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

test('it names the agent and the process, and what it gives to type ends only that', async () => {
  const own = ownArra('agent-has-it');
  own.put('notes/key.md', 'The spare key is with Muai.\n');
  await own.arra(['notes']);
  const agent = await agentOf(own, ['--all-tools']), { code, out } = await own.arra(['again']);
  const said = /^I changed nothing\. My index is open in \S+ \(arra mcp, process (\d+)\)\. Quit it, or end only arra there \((kill \1)\), and type this/;
  expect(out).toMatch(said);
  expect(code).toBe(1);
  expect((await own.type(`${said.exec(out)![2]} && arra again`)).out).toStartWith('I read your files again and made a new index: 1 note, 1 before, in ');
  await agent.end();
}, 30_000);
