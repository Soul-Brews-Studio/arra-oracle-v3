/** `arra` alone at a terminal shows what it knows and waits: each line is heard as after `arra`, and an empty one leaves. */
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { indexFile } from '@tests/_support/own-index.ts';

const here = ownArra('prompt');
beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  await here.arra(['notes']);
});

test('what it knows, then line after line', async () => {
  const index = fs.statSync(indexFile(here)).ino;
  const { code, shown } = await here.atTerminal([], [
    ['> ', 'where is the spare key\r'], ['> ', 'arra remember the well is dry\r'], ['> ', 'จำไว้ว่า ช่างประปาชื่อลุงชัย\r'], ['> ', 'how is the well\r'],
    ['> ', 'again\r'], ['> ', 'ช่างประปาชื่ออะไร\r'], ['> ', '\r'],
  ]);
  expect(code).toBe(0);
  const inOrder = ['I know 1 note', 'Ask me, or tell me something: remember ... (An empty line leaves.)', '\r\nThe spare key is with Auntie Muai.',
    '\r\nthe well is dry', '\r\nช่างประปาชื่อลุงชัย'].map((words) => shown.indexOf(words));
  expect(inOrder.every((place, i) => place > (inOrder[i - 1] ?? -1)), shown).toBe(true);
  expect(fs.readdirSync(path.join(here.root, 'told'))).toHaveLength(2);
  expect(fs.statSync(indexFile(here)).ino).not.toBe(index); // `again` found nobody who holds the index open
}, 30_000);

test('a line is worked on by a program that is gone when the prompt is left, and nobody can read it in the list of programs', async () => {
  const program = path.join(import.meta.dir, '../../../cli/src/commands/own-line.ts'), seen: string[] = [];
  const running = () => Bun.spawnSync(['ps', '-axwwo', 'command']).stdout.toString().split('\n').filter((line) => line.includes(program));
  const looking = setInterval(() => seen.push(...running()), 5);
  await here.atTerminal([], [['> ', 'where is the spare key\r'], ['> ', 'exit\r']]);
  clearInterval(looking);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((line) => line.includes('spare key'))).toEqual([]);
  expect(running()).toEqual([]);
}, 30_000);

test('where nobody sits at a terminal there is no prompt', async () => {
  const { code, out } = await here.arra([], { input: 'where is the spare key\n' });
  expect(out).toContain('What else I can do: arra help\n');
  expect(out).not.toContain('Ask me');
  expect(out).not.toContain('Auntie Muai');
  expect(code).toBe(0);
});
