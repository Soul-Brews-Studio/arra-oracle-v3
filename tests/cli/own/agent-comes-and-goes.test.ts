/** The process of an agent: read only on wish, on an empty memory too, and gone when the agent's program is gone. */
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { expect, test } from 'bun:test';

test('read only: nothing can be kept or taken away', async () => {
  const here = ownArra('agent-read-only');
  await here.arra(['remember', 'The spare key is with Auntie Muai.']);
  const agent = await agentOf(here, ['--read-only']);
  expect((await agent.tools()).map((tool) => tool.name)).toEqual(['ask', 'read']);
  expect(await agent.call('remember', { text: 'x' })).toMatchObject({ wrong: true });
  expect(agent.hello).not.toContain('`remember`');
  expect(await agent.end()).toBe(0);
});

test('an empty memory says so, and fills up while the agent talks', async () => {
  const here = ownArra('agent-empty');
  here.put('notes/2026-03-22.md', 'The wifi at the beach house is BaanTalay.\n');
  await here.arra(['notes']);
  await here.arra(['forget', 'notes']);
  const agent = await agentOf(here);
  expect(agent.hello).toContain('It is empty still');
  expect((await agent.call('ask', { question: 'wifi' })).text).toContain('This memory is empty');
  await here.arra(['notes']);
  expect((await agent.call('ask', { question: 'wifi' })).text).toContain('BaanTalay');
  await agent.end();
});

test('an answer that is on its way still comes when the input ends, and then the process ends', async () => {
  const here = ownArra('agent-ends');
  await here.arra(['remember', 'The spare key is with Auntie Muai.']);
  const agent = await agentOf(here), answer = agent.call('ask', { question: 'spare key' }), ended = agent.end();
  expect((await answer).text).toContain('Auntie Muai');
  expect(await ended).toBe(0);
});
