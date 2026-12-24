/** What an agent keeps for the person is a file like any other, is found at the terminal at once, and can be taken back. */
import { agentOf, type Agent } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const here = ownArra('agent-remembers');
let agent: Agent;
here.put('notes/2026-03-22.md', 'The wifi at the beach house is BaanTalay.\n');
beforeAll(async () => { await here.arra(['notes']); agent = await agentOf(here); });
afterAll(async () => { await agent.end(); });
const nameOf = (text: string) => /note (mine_\w+)/.exec(text)![1]!;

test('what the agent keeps is found by the person, and the other way round', async () => {
  const { text } = await agent.call('remember', { text: 'The spare key is with Auntie Muai.' });
  expect(text).toMatch(/^Kept: ~\/arra\//);
  expect((await here.arra(['where', 'is', 'the', 'spare', 'key'])).out).toContain('The spare key is with Auntie Muai.');
  await here.arra(['remember', 'The ladder is at the house of Ton.']);
  expect((await agent.call('ask', { question: 'ladder' })).text).toContain('The ladder is at the house of Ton.');
});

test('the same thing twice is kept once', async () => {
  expect((await agent.call('remember', { text: 'the spare key is with  Auntie Muai.' })).text).toStartWith('That was known already');
});

test('what was told is put aside when it should go, and the line that is given brings it back', async () => {
  const name = nameOf((await agent.call('ask', { question: 'spare key', many: 1 })).text), { text } = await agent.call('forget', { note: name });
  const [, aside, file] = /mv -n (\S+) (\S+)$/.exec(text)!;
  expect(fs.existsSync(aside!)).toBe(true);
  expect((await agent.call('ask', { question: 'spare key' })).text).not.toContain('Auntie Muai');
  fs.renameSync(aside!, file!);
  expect((await agent.call('ask', { question: 'spare key' })).text).toContain('Auntie Muai');
});

test('a file of the person is never taken away', async () => {
  const name = nameOf((await agent.call('ask', { question: 'wifi beach house', many: 1 })).text);
  expect(await agent.call('forget', { note: name })).toMatchObject({ wrong: true, text: expect.stringContaining('That is a file of the user') });
  expect(fs.existsSync(path.join(here.home, 'notes/2026-03-22.md'))).toBe(true);
  expect(await agent.call('forget', { note: 'mine_nothing' })).toMatchObject({ wrong: true, text: expect.stringContaining('I know no note mine_nothing') });
});
