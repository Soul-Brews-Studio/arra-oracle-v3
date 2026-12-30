/**
 * Whose a file is by its folder and its head alone (src/indexer/whose-file.ts): whose index run may take it, and who gets it by its path. `quokka` and
 * `numbat` are private, `blue` and `cedar` are open; `all` is a caller who asks for every space. What rows say comes on top: a-row-against-a-head.test.ts.
 */
import { afterAll, expect, test } from 'bun:test';
import { headOf } from '@/indexer/note-head.ts';
import { closedToReader, closedToRun, whoseFile } from '@/indexer/whose-file.ts';

const saved = process.env.ORACLE_PRIVATE_SPACES;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved; });

const WHO = ['default', 'blue', 'cedar', 'quokka', 'numbat'], EVERY = WHO.join(' ');
const SHARED = 'ψ/memory/learnings/2026-12-01_a.md', IN = (space: string) => `ψ/tenants/${space}/memory/learnings/2026-12-01_a.md`, PROJECT = 'github.com/quokka/notes/ψ/memory/learnings/2026-12-01_a.md';
const PRIVATE = 'arra_private: true', space = (id: string) => `arra_space: ${id}`;

const FILES: Array<[what: string, file: string, head: string[], runs: string, readers: string, list?: '']> = [
  ['a shared file that says nothing', SHARED, [], EVERY, `${EVERY} all`],
  ['a shared file that names the default space', SHARED, [space('default')], EVERY, `${EVERY} all`],
  ['a shared file of an open space', SHARED, [space('blue')], 'blue', 'blue all'],
  ['a shared file of two open spaces', SHARED, [space('blue'), space('cedar')], '', ''],
  ['a shared file of a private space: she may read it and has to move it', SHARED, [space('quokka'), PRIVATE], '', 'quokka'],
  ['the same without the word private', SHARED, [space('quokka')], '', 'quokka'],
  ['the same with the word turned round', SHARED, [space('quokka'), 'arra_private: false'], '', 'quokka'],
  ['the same where nobody has said that she is private', SHARED, [space('quokka'), PRIVATE], '', '', ''],
  ['a shared file that is private and names no space', SHARED, [PRIVATE], '', ''],
  ['a shared file that is not private and names no space', SHARED, ['arra_private: false'], EVERY, `${EVERY} all`],
  ['a file in an open space\'s folder', IN('blue'), [], 'blue', 'blue all'],
  ['the same with another open space\'s name in the head', IN('blue'), [space('cedar')], 'blue', 'blue all'],
  ['the same with a private space\'s name', IN('blue'), [space('quokka')], '', ''],
  ['the same with an open space\'s name and the word private', IN('blue'), [space('cedar'), PRIVATE], '', ''],
  ['the same calling itself private', IN('blue'), [space('blue'), PRIVATE], '', ''],
  ['a file in a private space\'s folder', IN('quokka'), [], 'quokka', 'quokka'],
  ['the same with an open space\'s name in the head', IN('quokka'), [space('blue')], 'quokka', 'quokka'],
  ['the same with another private space\'s name', IN('quokka'), [space('numbat'), PRIVATE], '', ''],
  ['the same where nobody has said that she is private', IN('quokka'), [], 'quokka', 'quokka all', ''],
  ['the same, and its head says so', IN('quokka'), [space('quokka'), PRIVATE], '', '', ''],
  ['a file in a project of a private space: its rows decide', PROJECT, [], EVERY, `${EVERY} all`],
  ['the same with her own words in the head: it lies in the right place', PROJECT, [space('quokka'), PRIVATE], EVERY, `${EVERY} all`],
  ['the same with another private space\'s name', PROJECT, [space('numbat'), PRIVATE], '', ''],
];
for (const [what, file, head, runs, readers, list] of FILES) test(`${what}: ${list === '' ? 'no private space is known, ' : ''}in the index of ${runs || 'nobody'}, read by ${readers || 'nobody'}`, () => {
  process.env.ORACLE_PRIVATE_SPACES = list ?? 'quokka,numbat';
  const whose = whoseFile(file, headOf(`---\n${head.map((line) => `${line}\n`).join('')}---\n\nwords\n`));
  expect(WHO.filter((me) => !closedToRun(whose, me)).join(' ')).toBe(runs);
  expect([...WHO.filter((me) => !closedToReader(whose, me)), ...(closedToReader(whose, undefined) ? [] : ['all'])].join(' ')).toBe(readers);
});
