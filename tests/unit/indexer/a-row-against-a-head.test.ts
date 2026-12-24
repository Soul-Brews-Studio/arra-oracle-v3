/**
 * A file's head says one thing and a row another (src/indexer/other-space-notes.ts): the note a tool of this space stored stays this space's, whatever somebody
 * typed into its head. A run's row does not stand, nor one that only points at the file, nor one against the space's folder the file lies in; and no
 * row goes for a word in a head.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { clear, dbMod, own, read, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { emptyDatabase, learn, privateList, run } from '@tests/_support/rebuild-kit.ts';
import { readHead } from '@/indexer/note-head.ts';
import { closedToCaller, filesOfOtherSpaces } from '@/indexer/other-space-notes.ts';
import { withoutPrivateFiles } from '@/vault/private-copies.ts';
import { hiddenFiles } from '@/vault/space-files.ts';

const { sqlite } = dbMod, FILE = 'ψ/memory/learnings/2026-12-01_a.md', WORDS = '# A\n\nthe words of the pebble, long enough to be a note\n';
beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); dbMod.setSetting('private_handoffs_before', String(Date.parse('2026-11-01'))); });
afterEach(() => privateList('quokka'));

const head = (...lines: string[]) => `---\n${lines.join('\n')}\n---\n`;
const leftOut = (me: string, file = FILE) => filesOfOtherSpaces(sqlite, [{ id: file, source_file: file }], me, { root: repoRoot }).has(file);
const byPath = (me: string | undefined, file = FILE) => closedToCaller(sqlite, [file], `${repoRoot}/${file}`, me);
const row = (id: string, createdBy: string, file = FILE, content = WORDS) => seed({ id, sourceFile: file, createdBy, content });

test('a tool\'s own note stays its space\'s under a head that names another one; one a run made does not', () => {
  write(FILE, head('arra_space: blue') + WORDS);
  expect([leftOut('default'), byPath('default')]).toEqual([true, true]);
  row('learning_2026-12-01_a', 'oracle_learn');
  expect([leftOut('default'), byPath('default'), byPath(undefined)]).toEqual([false, false, false]);
  sqlite.exec("UPDATE oracle_documents SET created_by = 'indexer'");
  expect([leftOut('default'), byPath('default')]).toEqual([true, true]);
});

test('nor does a row that only points at the file, or a part of a private note', () => {
  write(FILE, head('arra_space: blue') + WORDS);
  row('learning_2026-11-01_other', 'oracle_learn', FILE, 'quite other words, for another file');
  expect([leftOut('default'), byPath('default')]).toEqual([true, true]);
  sqlite.exec('DELETE FROM oracle_documents'); sqlite.exec('DELETE FROM oracle_fts');
  row('learning_hers', 'oracle_learn', 'ψ/tenants/quokka/memory/learnings/2026-12-01_b.md'); own('learning_hers', 'quokka');
  row('learning_hers_1', 'oracle_learn');
  expect([leftOut('default'), byPath('default')]).toEqual([true, true]);
});

test('no row stands against a folder: what lies in the folder of blue is blue\'s', () => {
  const file = 'ψ/tenants/blue/memory/learnings/2026-12-01_a.md';
  write(file, WORDS); row('learning_2026-12-01_a', 'oracle_learn', file);
  expect([leftOut('default', file), byPath('default', file), leftOut('blue', file), byPath('blue', file)]).toEqual([true, true, false, false]);
});

test('her own row does not open her file on a server that nobody has told that she is private: anybody could call himself quokka there', async () => {
  const file = sourceOf(await learn('quokka', 'a mossgate'))!;
  expect([leftOut('quokka', file), byPath('quokka', file)]).toEqual([false, false]);
  privateList(undefined);
  expect([leftOut('quokka', file), byPath('quokka', file), byPath(undefined, file)]).toEqual([true, true, true]);
});

test('a word typed into the head of a file a run has read: the run leaves the file out and takes no row away', async () => {
  write(FILE, WORDS);
  await run();
  const rows = () => sqlite.query('SELECT id, tenant_id, superseded_at FROM oracle_documents WHERE source_file = ? ORDER BY id').all(FILE), before = rows();
  expect(before).toHaveLength(1);
  write(FILE, head('arra_space: quokka', 'arra_private: true') + WORDS);
  for (let i = 0; i < 2; i += 1) {
    expect((await run()).join('\n')).toContain('Left for quokka: 1');
    expect(rows()).toEqual(before);
  }
});

test('a file that says it is hers and lies elsewhere: her own lists show it to her, so that she can move it, and to nobody else', () => {
  write(FILE, head('arra_space: quokka', 'arra_private: true') + WORDS);
  expect(['quokka', 'default', 'blue', undefined].filter((who) => !hiddenFiles(sqlite, [FILE], who, repoRoot).has(FILE))).toEqual(['quokka']);
});

test('text of a file that is not on the disk any more (an old commit of a vault): no row speaks for it, and an open space\'s name is no secret', () => {
  row('learning_2026-12-01_a', 'oracle_learn'); write(FILE, WORDS);
  const goes = (...lines: string[]) => withoutPrivateFiles(sqlite, [{ relativePath: FILE, content: head(...lines) + WORDS }]).length === 1;
  expect([goes('title: A'), goes('arra_space: blue'), goes('arra_space: quokka', 'arra_private: true')]).toEqual([true, true, false]);
  privateList(undefined);
  expect([goes('title: A'), goes('arra_space: blue'), goes('arra_space: quokka', 'arra_private: true')]).toEqual([true, true, false]);
  expect(readHead(`${repoRoot}/${FILE}`)).toBeNull();
  expect(read(FILE)).toBe(WORDS);
});
