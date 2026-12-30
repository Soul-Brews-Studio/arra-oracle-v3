// A row under a name and an id of its own that has the words of a private note: one sign at a time that it is no copy, or that it
// is more than a quote. Each is the only thing that speaks for it here.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, fileOf, move, oldNote, plan, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';

const { sqlite } = dbMod, H = 3_600_000, ID = 'learning_2026-12-03_mossgate', PAGE = 'github.com/acme/app/ψ/memory/learnings/harbour-page.md';
const TEXT = 'The mossgate lantern is lit at nine and put out at five, every day but the first of the month.\nNobody has seen who does it.\n';
const at = (id: string, ms: number) => sqlite.query('UPDATE oracle_documents SET created_at = ?1, updated_at = ?1, indexed_at = ?1 WHERE id = ?2').run(ms, id);
const said = () => { const { stale, alike, quotes } = plan(); return { stale, alike, quotes }; };
const copy = (text = TEXT, sourceFile = PAGE) => { seed({ id: 'page_0', sourceFile, createdBy: 'indexer', content: text }); at('page_0', Date.now()); };
beforeEach(() => { clear(); oldNote(ID, TEXT); at(ID, Date.now()); });

test('all of the words, later, and no source to look at: a copy', () => {
  copy();
  expect(said()).toEqual({ stale: ['page_0'], alike: [], quotes: [] });
});

test('the row was in the index before the note was written: no copy', () => {
  copy(); at('page_0', Date.now() - 4 * H);
  expect(said()).toEqual({ stale: [], alike: [], quotes: [] });
});

test('its file is older than the note, though it was indexed later: no copy', () => {
  copy(); write(PAGE, TEXT);
  const old = new Date(Date.now() - 4 * H); fs.utimesSync(path.join(repoRoot, PAGE), old, old);
  expect(said()).toEqual({ stale: [], alike: [], quotes: [] });
});

test('nearly all of the note and a line more, in a file that is there: more than a quote, so closed', () => {
  const more = `${TEXT}And a line of somebody else.\n`;
  copy(more); write(PAGE, more);
  expect(said()).toEqual({ stale: [], alike: ['page_0'], quotes: [] });
});

test('a tool of default wrote its own note into a file of the same name elsewhere: the sections of it are its own', () => {
  const file = 'github.com/acme/app/ψ/memory/learnings/2026-12-03_mossgate.md';
  seed({ id: 'my-own-note', sourceFile: file, createdBy: 'oracle_learn', content: 'about bread, flour, water and salt, which default wrote itself' });
  copy('about bread, flour, water and salt', file);
  expect(said()).toEqual({ stale: [], alike: [], quotes: [] });
});

/** The note's own file is gone, and these are there with its words, `hours` old: written by hand, no row and no trace names them. */
const gone = (files: string[], hours = 0, text = TEXT) => {
  fs.renameSync(path.join(repoRoot, fileOf(ID)), path.join(repoRoot, '..', `gone-${Math.random()}.md`));
  for (const file of files) { write(file, text); const when = new Date(Date.now() - hours * H); fs.utimesSync(path.join(repoRoot, file), when, when); }
};
const planned = () => { const { files, left, quotingFiles } = plan(); return { moves: files.map((item) => item.from), left, quotingFiles }; };
const HAND = 'ψ/memory/learnings/guide.md';

test('one file written after the note has its words: the renamed file, so it moves', () => {
  gone([HAND]);
  expect(planned()).toEqual({ moves: [HAND], left: [], quotingFiles: [] });
});

test('one that was there before the note is somebody else\'s: it is not moved, and it is read as before', async () => {
  gone([HAND], 4);
  expect(planned()).toEqual({ moves: [], left: [], quotingFiles: [] });
  expect(await READERS['oracle_read by path']!('default', HAND)).toContain('mossgate lantern');
});

/** What anybody may have the server write: a hand-off is his text, head and all; the file of a learned note has its own id in the head. */
const OTHERS: Record<string, [string, string]> = {
  'a hand-off with the id of the note, a line of it and other words': ['ψ/inbox/handoff/2026-12-24_09-00_x.md', `---\narra_id: ${ID}\n---\n\n${TEXT.split('\n')[0]}\n\nThe house is sold, says somebody else.\n`],
  'a hand-off with the very words of the note': ['ψ/inbox/handoff/2026-12-24_09-00_x.md', TEXT],
  'a note with another id and the very words, whose row has another name by now': ['ψ/memory/learnings/2026-12-24_x.md', `---\narra_id: learning_2026-12-24_x\nsource: says somebody else\n---\n\n${TEXT}`],
};
for (const [what, [file, text]] of Object.entries(OTHERS)) test(`${what} is not the note's own file: it is closed and counted, and the renamed file moves all the same`, async () => {
  gone([]); write(file, text);
  expect(planned()).toEqual({ moves: [], left: [file], quotingFiles: [] });
  write(HAND, TEXT); expect(planned()).toEqual({ moves: [HAND], left: [file], quotingFiles: [] });
  move(); expect([sourceOf(ID)!.startsWith('ψ/tenants/relic/'), fs.readFileSync(path.join(repoRoot, sourceOf(ID)!), 'utf-8').includes('somebody else'), fs.readFileSync(path.join(repoRoot, file), 'utf-8')]).toEqual([true, false, text]);
});

test('a page with nothing of the note but its id in the head, which somebody copied along: closed and counted, not moved', () => {
  gone([HAND], 0, `---\narra_id: ${ID}\n---\n\nAll about bread: flour, water, salt and a long night in a cold room.\n`);
  expect(planned()).toEqual({ moves: [], left: [HAND], quotingFiles: [] });
});

test('two files have them: which one is the note\'s nobody can say, so none is moved', () => {
  gone([HAND, 'ψ/memory/learnings/other.md']);
  expect(planned()).toEqual({ moves: [], left: [HAND, 'ψ/memory/learnings/other.md'], quotingFiles: [] });
});

test('a few words are anybody\'s: a file with the very same three is not moved', () => {
  clear(); oldNote(ID, 'buy more milk\n'); at(ID, Date.now());
  gone([HAND], 0, 'buy more milk\n');
  expect(planned()).toEqual({ moves: [], left: [], quotingFiles: [HAND] });
});
