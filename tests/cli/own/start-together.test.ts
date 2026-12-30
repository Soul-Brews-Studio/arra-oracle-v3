/** Several commands at the very first moment: the arra is made once, the index is built once, and what each was told is kept. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

test('six notes, two folders and an agent at once', async () => {
  const here = ownArra('together');
  here.put('notes/a.md', 'The well is dry.\n');
  here.put('work/b.md', 'The kiln fires on Friday.\n');
  const boats = [1, 2, 3, 4, 5, 6].map((n) => `Boat number ${n} is at pier ${n}.`);
  const agent = agentOf(here, ['~/arra']).then(async (one) => [await one.end(), '']); // one that could not open the index says no hello
  const all = [...boats.map((boat) => ['remember', boat]), ['notes'], ['work']].map((words) => here.arra(words).then(({ code, err }) => [code, err]));
  expect(await Promise.all([...all, agent])).toEqual(Array(9).fill([0, '']));
  expect(fs.readdirSync(path.join(here.root, 'told'))).toHaveLength(6);
  expect((await here.arra(['where is boat number 4'])).out).toContain(boats[3]!);
  expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  expect((await here.arra(['when does the kiln fire'])).out).toContain('The kiln fires on Friday.');
}, 60_000);
