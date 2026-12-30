// A page the default space had before a private note was stored with the same words is its own, whatever its owner does to it afterwards: the FILE is asked, not
// each row an index run makes of it. And a page that quotes some of a note does not hold more of it because an earlier run's rows are still there.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, move, repoRoot, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { asBefore, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { handleSearch } from '@/tools/search.ts';

const { sqlite } = dbMod, PAGE = 'ψ/memory/learnings/2026-11-01_page.md', NOTE = 'ψ/memory/learnings/2026-12-03_mossgate.md', SAME_NAME = 'ψ/memory/learnings/sub/2026-12-03_mossgate.md';
/** A private note of yesterday, in the shared folder where the notes of every space lay. */
const privateNote = async (words: string) => asBefore(await learnIn('relic', words), NOTE);
/** The owner's page, from before it. */
const older = (file: string) => fs.utimesSync(path.join(repoRoot, file), new Date(Date.now() - 48 * 3_600_000), new Date(Date.now() - 48 * 3_600_000));
const lines = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Line ${from + i} of the harbour page tells how the tide of day ${from + i} was, ${'and the keeper wrote it down with care, '.repeat(6)}as always.`);
const page = (...parts: string[][]) => `${parts.map((part, i) => (i ? `## Part ${i}\n\n` : '') + part.join('\n\n')).join('\n\n')}\n`;
const rowsOf = (file: string) => (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').all(file) as Array<{ id: string }>).map(({ id }) => id);
const left = () => { const { copies, unsure } = countPrivateLeft(sqlite, repoRoot); return { copies, unsure }; };
/** Whether everybody without the private token reads the whole page, by its path and by the id of every row it has or had. */
async function open(file: string): Promise<void> {
  const ids = rowsOf(file), text = fs.readFileSync(path.join(repoRoot, file), 'utf-8');
  expect(ids.length).toBeGreaterThan(0);
  for (const who of [undefined, 'default']) for (const door of ['oracle_read by path', 'GET /api/file']) expect([who, door, (await READERS[door]!(who, file)).includes(text.split('\n')[0]!)]).toEqual([who, door, true]);
  expect([...closedAmong(sqlite, ids)]).toEqual([]);
  const { results } = toolJson(await runWithTenant('default', () => handleSearch(toolContext(), { query: 'harbour page', mode: 'fts', limit: 20 } as never))).out as { results: Array<{ source_file: string }> };
  expect(results.some((hit) => hit.source_file === file)).toBe(true);
  expect(left()).toEqual({ copies: 0, unsure: 0 });
}
const shut = async (file: string) => {
  for (const door of ['oracle_read by path', 'GET /api/file']) expect(await READERS[door]!('default', file)).not.toContain('harbour page');
  expect(closedAmong(sqlite, rowsOf(file)).size).toBe(rowsOf(file).length);
};
beforeEach(() => clear());

const EDITS: Record<string, [before: string, after: string]> = {
  'puts headings in': [page(lines(0, 12)), page(lines(0, 4), lines(4, 8), lines(8, 12))],
  'takes the headings out': [page(lines(0, 4), lines(4, 8), lines(8, 12)), page(lines(0, 12))],
  'adds a section in the middle': [page(lines(0, 6), lines(6, 12)), page(lines(0, 6), lines(30, 32), lines(6, 12))],
  'adds two lines at the end': [page(lines(0, 12)), page([...lines(0, 12), ...lines(30, 32)])],
};
for (const [edit, [before, after]] of Object.entries(EDITS)) for (const [what, words] of [['the words of the whole page', before], ['the words of one long section of it', page(lines(6, 12))]] as const)
  for (const [name, file] of [['', PAGE], [' under the same dated name', SAME_NAME]] as const) for (const moved of [false, true])
    test(`a private note has ${what}${name}${moved ? ', and moved to its own folder' : ''}: the owner ${edit}, and the page stays open`, async () => {
      write(file, before); older(file); await reindex();
      await privateNote(words);
      if (moved) move();
      await open(file);
      write(file, after); await reindex();
      await open(file);
      await reindex();
      await open(file);
    });

test('a page from after the note quotes 6 of its 10 lines: open, also when it gets headings', async () => {
  await privateNote(page(lines(0, 10)));
  write(PAGE, page([...lines(0, 6), ...lines(20, 24)])); await reindex();
  await open(PAGE);
  for (const next of [page(lines(0, 3), lines(3, 6), lines(20, 24)), page([...lines(0, 6), ...lines(20, 25)]), page(lines(0, 6), lines(20, 25))]) { write(PAGE, next); await reindex(); await open(PAGE); }
});

/** An index run of a build that knew no closed notes: it took whatever lay in the shared folder. Then this one starts. */
async function olderRun(text: string): Promise<void> {
  const list = process.env.ORACLE_PRIVATE_SPACES;
  delete process.env.ORACLE_PRIVATE_SPACES;
  try { write(PAGE, text); await reindex(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  refreshClosed(sqlite, repoRoot);
}
/** The rows of the page with words of the note, those the file has and those it had. */
const withItsWords = (replaced: boolean) => (sqlite.query(`SELECT d.id FROM oracle_documents d JOIN oracle_fts f USING (id) WHERE source_file = ? AND superseded_by IS ${replaced ? 'NOT ' : ''}NULL AND content LIKE '%harbour page%'`).all(PAGE) as Array<{ id: string }>).map(({ id }) => id);
const remark = (part: string[], i: number) => [`A remark of the default space on part ${i}, in words of its own.`, ...part];
const BREAD = 'A bread recipe of the default space, with nothing of anybody else in it.\n';

for (const [what, first, then] of [
  ['the words of the note', page(lines(0, 12)), page(lines(0, 4), lines(4, 8), lines(8, 12))],
  ['the words of the note, with a word of its own in each part', page([...lines(0, 12)]), page(...[lines(0, 4), lines(4, 8), lines(8, 12)].map(remark))],
] as const) test(`a page from after the note with ${what} is closed, also with other headings, and its old rows when the file has other words`, async () => {
  await privateNote(page(lines(0, 12)));
  await olderRun(first);
  await shut(PAGE);
  await olderRun(then);
  await shut(PAGE);
  await olderRun(BREAD);
  const old = withItsWords(true);
  expect([old.length > 6, withItsWords(false)]).toEqual([true, []]);
  expect(closedAmong(sqlite, old).size).toBe(old.length);
});
