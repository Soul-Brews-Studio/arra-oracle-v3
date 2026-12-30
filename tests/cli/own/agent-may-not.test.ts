/** What a shell closes for an agent is closed in an own arra too, though it hears nothing else there that a shell says to a server (name-arra.ts). */
import { beforeAll, expect, test } from 'bun:test';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('agent-may-not');
beforeAll(async () => { await here.arra(['remember', 'The kiln fires on Friday.']); });

async function toolsWith(words: string[], env: Record<string, string>): Promise<string[]> {
  const agent = await agentOf(here, [...words, '~/arra'], { env }), names = (await agent.tools()).map(({ name }) => name);
  await agent.end();
  return names;
}

test('writing', async () => {
  expect(await toolsWith([], { ORACLE_READ_ONLY: 'true' })).toEqual(['ask', 'read']);
  const all = await toolsWith(['--all-tools'], { ORACLE_READ_ONLY: 'true' });
  expect([all.includes('oracle_search'), all.includes('oracle_learn')]).toEqual([true, false]);
});

test('one tool', async () => {
  const all = await toolsWith(['--all-tools'], { ORACLE_DISABLED_TOOLS: 'oracle_learn' });
  expect([all.includes('oracle_search'), all.includes('oracle_learn')]).toEqual([true, false]);
});
