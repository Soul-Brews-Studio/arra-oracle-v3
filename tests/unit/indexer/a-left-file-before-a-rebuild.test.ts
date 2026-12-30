// An older private note that the move leaves in the shared folder says nowhere whose it is: only its row closes it, and a rebuild from the files has
// no row. Two lines in its head, typed before the rebuild, close it to everybody else, and the private run prints the way home.
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, count, fileOf, oldNote, plan, read, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { emptyDatabase, privateList, run, spacesWith, WORD } from '@tests/_support/rebuild-kit.ts';
import { notesCommand } from '@/cli/commands/notes.ts';

const ID = 'learning_2026-12-03_left', FILE = fileOf(ID), WORDS = `the ${WORD.quokka} words of an older note, enough of them to know it by\n`;
beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });
afterEach(() => privateList('quokka'));

/** Ways an older note comes to be left: what its file is like now, and where the two lines go. */
const LEFT: Array<[string, string]> = [
  ['a mark before its head', `\uFEFF---\narra_id: ${ID}\ntitle: t\n---\n\n${WORDS}and an edit\n`],
  ['edited by hand, and its file never had an id', `---\ntitle: t\n---\n\n${WORDS}and an edit\n`],
  ['an empty line before its head', `\n---\narra_id: ${ID}\ntitle: t\n---\n\n${WORDS}and an edit\n`],
  ['edited, and no head at all', `${WORDS}and an edit\n`],
];
const typed = (text: string) => { const lines = 'arra_space: quokka\narra_private: true\n'; return /^\s*---\n/.test(text) ? text.replace('---\n', `---\n${lines}`) : `---\n${lines}---\n\n${text}`; };
/** Every way a caller without a token reads files or notes. The word of the old note must not come up in any. */
const asNobody = () => shownTo(undefined, FILE, [], WORD.quokka);
async function dryRun(): Promise<string> {
  const said: string[] = [], spy = spyOn(console, 'log').mockImplementation((...words: unknown[]) => { said.push(words.join(' ')); });
  try { expect(await notesCommand(['move-private-files'])).toBe(0); } finally { spy.mockRestore(); }
  return said.join('\n');
}

test.each(LEFT)('%s: the two lines typed before the rebuild keep it closed, and the mv the private run prints brings it home', async (_, text) => {
  oldNote(ID, WORDS, 'quokka'); write(FILE, text);
  expect([count('quokka').unsure, plan().left]).toEqual([1, [FILE]]);
  expect(await asNobody()).toEqual([]);
  expect(await dryRun()).toMatch(/1 file\(s\) that stay .*arra_space: <space>.*arra_private: true/);
  write(FILE, typed(text));
  expect(await dryRun()).not.toContain('that stay');
  emptyDatabase();
  await run();
  expect([spacesWith(WORD.quokka), await asNobody()]).toEqual([[], []]);
  const way = (await run('quokka')).flatMap((said) => said.split('\n')).filter((line) => line.includes('mv -n'));
  expect([way.length, spacesWith(WORD.quokka)]).toEqual([1, []]);
  expect(Bun.spawnSync(['sh', '-c', way[0]!], { env: { ...process.env }, cwd: root }).exitCode).toBe(0);
  expect([fs.existsSync(path.join(repoRoot, FILE)), read(FILE.replace('ψ/', 'ψ/tenants/quokka/'))]).toEqual([false, typed(text)]);
  for (const space of [undefined, 'quokka', undefined]) await run(space);
  expect([spacesWith(WORD.quokka), await asNobody()]).toEqual([['quokka'], []]);
});

test("a page of the owner's own with the id of a private note in its head: the dry run says to take that line out, and without it the page is open", async () => {
  oldNote(ID, WORDS, 'quokka');
  const file = 'ψ/memory/learnings/a-page.md', own = 'the garden page of the owner, with enough words of his own to be a page of its own\n', garden = () => shownTo(undefined, file, [], 'garden');
  write(file, `---\narra_id: ${ID}\ntitle: a page\n---\n\n${own}`);
  await run();
  expect([plan().left, await garden()]).toEqual([[file], []]);
  expect(await dryRun()).toMatch(/1 of them have the `arra_id:` of a note in the head.*take it out and index again/);
  write(file, `---\ntitle: a page\n---\n\n${own}`);
  await run();
  expect([plan().left, await garden()]).toEqual([[], expect.arrayContaining(['search', 'GET /api/file'])]);
  expect(await dryRun()).not.toContain('`arra_id:`');
});

test('without the two lines the default space has it after the rebuild: nothing in the file says otherwise, so the docs and the move say it before', async () => {
  oldNote(ID, WORDS, 'quokka'); write(FILE, LEFT[1]![1]);
  await run();
  expect(spacesWith(WORD.quokka)).toEqual(['quokka']);
  expect(await asNobody()).toEqual([]);
  emptyDatabase();
  await run();
  expect([spacesWith(WORD.quokka), await asNobody()]).toEqual([['default'], expect.arrayContaining(['search', 'GET /api/file'])]);
  for (const [page, line] of [['rebuild-from-files.md', 0], ['private-spaces.md', 0]] as const) expect([page, fs.readFileSync(path.resolve(import.meta.dir, '../../../docs', page), 'utf-8').split('\n').filter((l) => /arra_space: <space>/.test(l)).length > line]).toEqual([page, true]);
});
