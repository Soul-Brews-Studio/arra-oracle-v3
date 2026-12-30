/**
 * An agent keeps `arra mcp` running all day. While it asks nothing it has nothing open: a person starts over beside it, and what the agent asks next is
 * answered from what is there then. What is wrong with the index it is told at its question, and when that is mended it goes on: nobody has to start it anew.
 */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { meant } from '@tests/_support/notes-on-disk.ts';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const ASK = { question: 'where is the spare key' }, MADE = 'I read your files again and made a new index: 1 note, 1 before, in ';

test('a start-over right after its question waits a moment for it, and both get what they want', async () => {
  const here = ownArra('agent-waits');
  await here.arra(['remember', 'The spare key is with Auntie Muai.']);
  const agent = await agentOf(here);
  expect((await agent.call('ask', ASK)).text).toContain('Auntie Muai');
  const { code, out } = await here.arra(['again']);
  expect([code, out.slice(0, MADE.length)]).toEqual([0, MADE]);
  expect((await agent.call('ask', ASK)).text).toContain('Auntie Muai');
  expect(await agent.end()).toBe(0);
}, 30_000);

test('a damaged index is said to the agent, with what to type, and after that it is answered', async () => {
  const here = ownArra('agent-damaged');
  await here.arra(['remember', 'The spare key is with Auntie Muai.']);
  for (const name of ['oracle.db-wal', 'oracle.db-shm']) fs.rmSync(path.join(here.root, '.arra', name), { force: true });
  fs.writeFileSync(path.join(here.root, '.arra/oracle.db'), `not an index ${'x'.repeat(5000)}`);
  const agent = await agentOf(here), WRONG = 'My index is damaged. Your notes are files and are not touched. To make it anew: arra again';
  expect(agent.hello).toBe(`This is the memory of the user. I cannot open it just now. ${WRONG}`);
  expect((await agent.tools()).map((tool) => tool.name)).toEqual(['ask', 'remember', 'forget', 'read']);
  expect(await agent.call('ask', ASK)).toEqual({ text: WRONG, wrong: true });
  expect((await here.arra(['again'])).code).toBe(0);
  expect(await agent.call('ask', ASK)).toMatchObject({ text: expect.stringContaining('Auntie Muai'), wrong: false });
  await agent.end();
}, 30_000);

test('questions while a start-over is at work wait for it, and none is lost', async () => {
  const here = ownArra('agent-beside');
  await here.arra(['remember', 'The spare key is with Auntie Muai.']);
  const agent = await agentOf(here);
  for (let n = 0; n < 4; n++) {
    const over = here.arra(['again']);
    await Bun.sleep(100 * n);
    expect((await agent.call('ask', ASK)).text).toContain('Auntie Muai');
    const { code, out } = await over;
    expect([code, code ? out : '']).toEqual([0, '']);
  }
  await agent.end();
}, 60_000);

test('what it reads by itself is read to the end, though the agent asks nothing and that takes longer than it stays', async () => {
  const embedder = madeUpEmbedder(), here = ownArra('agent-reads', { embedder: embedder.url });
  here.put('notes/key.md', 'The spare key is with Auntie Muai.\n');
  await here.arra(['notes']);
  here.put('notes/heron.md', 'The heron nests on the old crane.\n');
  embedder.slow = 4500;
  const agent = await agentOf(here);
  for (let n = 0; n < 100 && (await meant(here.root)).length < 2; n++) await Bun.sleep(100);
  expect(await meant(here.root)).toHaveLength(2);
  await agent.end();
  embedder.stop();
}, 30_000);
