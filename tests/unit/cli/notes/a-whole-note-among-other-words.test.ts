// A page with an old private note in it, word for word, and far more words of its own: whoever reads the page reads the whole note. It is closed and counted, however little of
// the page the note is, and it is kept: no run and no move takes a row of it out. A page with a part of the note is open, and counted.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, dbPath, move, repoRoot, root, runWithTenant, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { learnBefore, reindex } from '@tests/_support/space-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), EXPORT = path.join(root, 'docs/export'), PROJECT = 'github.com/acme/app', LEARNED = 'ψ/memory/learnings';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells of day ${i}.`);
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const without = async (run: () => Promise<unknown>) => { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } };
const PLACES: Record<string, { dir: string; row: string; run: () => Promise<unknown> }> = {
  'the notes folder': { dir: path.join(repoRoot, LEARNED), row: LEARNED, run: () => reindex() },
  'a project, which the row has in a column': { dir: path.join(ALL, PROJECT, LEARNED), row: LEARNED, run: () => runOn(path.join(ALL, PROJECT)) },
  'a project, which the row has in the path': { dir: path.join(ALL, PROJECT, LEARNED), row: `${PROJECT}/${LEARNED}`, run: () => runOn(ALL) },
  'a mined folder': { dir: EXPORT, row: 'mine/export', run: () => runWithTenant(undefined, () => mineFolder({ dir: EXPORT, dbPath })) },
};
const NOTES = { two: lines('twopier', 2), four: lines('fourpier', 4), ten: lines('tenpier', 10), thirty: lines('thirtypier', 30), keys: Array.from({ length: 12 }, (_, i) => `harbour key ${i} red`) };
const names = Object.keys(NOTES) as Array<keyof typeof NOTES>;
/** One paragraph: the words of the owner, the lines, and more words of his. */
const page = (what: string, some: string[], n: number) => `# A day\n\n${[...lines(`${what}dusk`, 2 * n), ...some, ...lines(`${what}dawn`, n)].join('\n')}\n`;
const rows = (file: string) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(file) as Array<{ id: string }>).map(({ id }) => id);

beforeEach(async () => {
  clear(); for (const dir of [ALL, EXPORT]) fs.rmSync(dir, { recursive: true, force: true });
  write(`${LEARNED}/2026-12-01_bread.md`, 'a bread recipe\n');
  for (const name of names) await learnBefore('relic', NOTES[name].join('\n'));
});
afterAll(() => { for (const dir of [ALL, EXPORT]) fs.rmSync(dir, { recursive: true, force: true }); });

for (const [where, place] of Object.entries(PLACES)) for (const earlier of [true, false])
  test(`in ${where}, ${earlier ? 'which an older build read' : 'which nobody has read yet'}: with the whole note closed, counted and kept, with a part of it open`, async () => {
    fs.mkdirSync(place.dir, { recursive: true });
    for (const name of names) {
      fs.writeFileSync(path.join(place.dir, `whole-${name}.md`), page(`${name}whole`, NOTES[name], NOTES[name].length));
      fs.writeFileSync(path.join(place.dir, `part-${name}.md`), page(`${name}part`, NOTES[name].slice(0, Math.ceil(NOTES[name].length / 2)), NOTES[name].length));
    }
    if (earlier) await without(place.run);
    const made = names.map((name) => rows(`${place.row}/whole-${name}.md`));
    if (earlier) expect(made.every((ids) => ids.length > 0)).toBe(true);
    for (const next of [countPrivateNotes, place.run, () => reindex(), () => move(), place.run, countPrivateNotes]) {
      await next();
      for (const [i, name] of names.entries()) {
        const file = `${place.row}/whole-${name}.md`, ids = rows(file);
        expect([name, closedAmong(sqlite, ids).size, await shownTo(undefined, file, ids, `${name}wholedusk`)]).toEqual([name, ids.length, []]);
        if (earlier) expect([name, ids]).toEqual([name, made[i]!]);
        const half = rows(`${place.row}/part-${name}.md`);
        if (earlier) expect([name, half.length > 0, closedAmong(sqlite, half).size]).toEqual([name, true, 0]);
      }
      if (earlier) expect(countPrivateLeft(sqlite, repoRoot).unsure).toBeGreaterThanOrEqual(names.length); // at least one row of each
    }
  });

test('a page with a long title of its own over the whole of a short note is no quote, also when the file of the note was edited by hand since', async () => {
  const file = path.join(repoRoot, sourceOf(await learnBefore('relic', 'the code is 4711'))!), words = fs.readFileSync(file, 'utf-8').replace(/^---\n[^]*?\n---\n/, '');
  fs.mkdirSync(EXPORT, { recursive: true }); fs.writeFileSync(path.join(EXPORT, 'keys.md'), `The keys of the harbour, as whoever has the watch on the pier at night has to know them by heart\n${words}`);
  await without(PLACES['a mined folder']!.run);
  fs.writeFileSync(file, 'something else, typed by hand\n');
  await countPrivateNotes();
  expect([rows('mine/export/keys.md').length, closedAmong(sqlite, rows('mine/export/keys.md')).size, countPrivateLeft(sqlite, repoRoot).quotes]).toEqual([1, 1, 0]);
});

test('a page with headings, a line of the note and a line of the owner under each, and its file is gone: every row is closed', async () => {
  const note = lines('pilot', 6), file = path.join(repoRoot, LEARNED, '2026-12-05_page.md'), row = `${LEARNED}/2026-12-05_page.md`;
  await learnBefore('relic', note.join('\n'));
  fs.writeFileSync(file, `# A day\n\n${note.map((line, i) => `## Part ${i}\n\n${line}\n${lines('dock', 6)[i]!}\n`).join('\n')}`);
  await without(() => reindex());
  const made = rows(row);
  expect(made.length).toBeGreaterThan(5);
  fs.unlinkSync(file); await countPrivateNotes();
  expect([closedAmong(sqlite, made).size, await shownTo(undefined, row, made, 'dock')]).toEqual([made.length, []]);
});

for (const where of ['a project, which the row has in a column', 'a project, which the row has in the path']) test(`in ${where}, and its owner takes the headings out: every row it has now is closed, also one without a word of the note`, async () => {
  const note = lines('pilot', 6), dock = lines('dock', 60), place = PLACES[where]!, at = path.join(place.dir, '2026-12-05_page.md'), file = `${place.row}/2026-12-05_page.md`;
  const now = () => sqlite.query("SELECT id, content FROM oracle_documents JOIN oracle_fts USING (id) WHERE source_file = ? AND tenant_id = 'default' AND superseded_by IS NULL").all(file) as Array<{ id: string; content: string }>;
  await learnBefore('relic', note.join('\n')); fs.mkdirSync(place.dir, { recursive: true });
  fs.writeFileSync(at, `# A day\n\n## Said\n\n${note.join('\n')}\n\n## Mine\n\n${dock.join('\n')}\n`); await place.run();
  fs.writeFileSync(at, `# A day\n\n${[...note, ...dock].join('\n')}\n`);
  for (const next of [place.run, countPrivateNotes]) {
    await next();
    const made = now();
    expect([made.some(({ content }) => !content.includes('pilot')), rows(file).length > made.length, closedAmong(sqlite, made.map(({ id }) => id)).size]).toEqual([true, true, made.length]);
  }
});
