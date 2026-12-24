/** Several commands at the very first moment: the arra is made once, the index is built once, and what each was told is kept. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asAgent } from '@tests/_support/agent-kit.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

test('six notes, two folders and an agent at once', async () => {
  const here = ownArra('together');
  here.put('notes/a.md', 'The well is dry.\n');
  here.put('work/b.md', 'The kiln fires on Friday.\n');
  const boats = [1, 2, 3, 4, 5, 6].map((n) => `Boat number ${n} is at pier ${n}.`);
  const all = await Promise.all([...boats.map((boat) => here.arra(['remember', boat])), here.arra(['notes']), here.arra(['work'])]
    .concat(asAgent(here.start(['mcp', '~/arra'])).then(({ code, log }) => ({ code, out: '', err: /rror/.test(log) ? log : '' }))));
  expect(all.map(({ code, err }) => [code, err])).toEqual(all.map(() => [0, '']));
  expect(fs.readdirSync(path.join(here.root, 'told'))).toHaveLength(6);
  expect((await here.arra(['where is boat number 4'])).out).toContain(boats[3]!);
  expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  expect((await here.arra(['when does the kiln fire'])).out).toContain('The kiln fires on Friday.');
}, 60_000);
