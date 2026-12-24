/** The memory of the person and of the agent is one: what `arra mcp` keeps is found by `arra`, and what the person keeps is found by the agent. */
import { expect, test } from 'bun:test';
import { asAgent } from '@tests/_support/agent-kit.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('agent-and-person');
here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');

test('the line a person gives to an agent makes the arra, too, when it is the first that is typed', async () => {
  const { tools, answers, code, log } = await asAgent(here.start(['mcp', here.root]), [['oracle_learn', { pattern: 'The kiln fires on Friday.' }]]);
  expect(tools).toContain('oracle_search');
  expect(answers[0]).toContain('"success": true');
  expect(log).toStartWith('I live in ~/arra: what you tell me is kept there.'); // beside the answers, never between them
  expect(code).toBe(0);
});

test('what the agent keeps the person finds', async () => {
  const { code, out } = await here.arra(['when does the kiln fire']);
  expect(out).toContain('The kiln fires on Friday.');
  expect(code).toBe(0);
});

test('what the person keeps and reads the agent finds, in a program of its own', async () => {
  await here.arra(['remember', "The ladder is at Ton's house."]);
  await here.arra(['notes']);
  const { answers } = await asAgent(here.start(['mcp', here.root]), [['oracle_search', { query: 'ladder' }], ['oracle_search', { query: 'spare key' }]]);
  expect(answers[0]).toContain("The ladder is at Ton's house.");
  expect(answers[1]).toContain('The spare key is with Auntie Muai.');
});

test('plain arra mcp is the same one where there is no other arra, and nobody was asked for a server', async () => {
  const { answers } = await asAgent(here.start(['mcp']), [['oracle_search', { query: 'kiln' }]]);
  expect(answers[0]).toContain('The kiln fires on Friday.');
  expect(here.refused()).toEqual(['/api/v1/ping']);
});
