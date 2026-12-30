// A page of the owner may have the dated file name of an old private note: two programs named their notes after the same first words of one day. In the folder of a
// project the row says `ψ/memory/learnings/<name>` for both, and only the files tell them apart. The page is judged by its words, like one under any other name.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call, READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, move, plan, read, readIn, repoRoot, root, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, found, headersOf, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/app', DAY = 86_400_000;
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`);
const NOTE = lines('harbour', 20), OWN = lines('garden', 6), page = (...parts: string[][]) => `# A page\n\n${parts.map((part, i) => `## Part ${i}\n\n${part.join('\n')}`).join('\n\n')}\n`;
const NAME = '2026-12-20_the-tide-at-the-pier.md', NOTE_FILE = `ψ/memory/learnings/${NAME}`, learnNote = async () => asBefore(await learnIn('relic', NOTE.join('\n')), NOTE_FILE);

const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const PLACES = {
  'a project, which the row has in a column': { dir: path.join(ALL, PROJECT, 'ψ/memory/learnings'), row: NOTE_FILE, run: () => runOn(path.join(ALL, PROJECT)) },
  'a project, which the row has in the path': { dir: path.join(ALL, PROJECT, 'ψ/memory/learnings'), row: `${PROJECT}/${NOTE_FILE}`, run: () => runOn(ALL) },
  'another folder of the notes root': { dir: path.join(repoRoot, 'ψ/memory/learnings/app'), row: `ψ/memory/learnings/app/${NAME}`, run: () => reindex() },
} as const;
type Place = (typeof PLACES)[keyof typeof PLACES];
const put = (place: Place, text: string, days = 0) => { const file = path.join(place.dir, NAME), at = new Date(Date.now() - days * DAY); fs.mkdirSync(place.dir, { recursive: true }); fs.writeFileSync(file, text); fs.utimesSync(file, at, at); };
/** As an older build read it, which knew nothing of private spaces. */
async function before(run: () => Promise<unknown>): Promise<void> {
  const list = process.env.ORACLE_PRIVATE_SPACES;
  delete process.env.ORACLE_PRIVATE_SPACES;
  try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
}
/** The rows of the page that say this word, how many of them are closed, and whether the note's own words come out through any of them. */
async function look(place: Place, word = 'garden') {
  const ids = found(word, 'default').filter((id) => sourceOf(id) === place.row), shut = closedAmong(sqlite, ids).size;
  const said = await Promise.all([...ids.map((id) => readIn(undefined, id)), ...['oracle_read by path', 'GET /api/file'].map((door) => READERS[door]!(undefined, NOTE_FILE))]);
  return { there: ids.length > 0, closed: shut, private: said.filter((text) => text.includes('harbour')).length };
}
const OPEN = { there: true, closed: 0, private: 0 };

let note = '';
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

for (const [where, place] of Object.entries(PLACES)) for (const when of ['an older build read before the note', 'an older build read after the note', 'nobody has read yet'] as const)
  test(`a page with other words in ${where}, which ${when}: open and found after the update, each run, a count, an edit and the move`, async () => {
    if (when === 'an older build read before the note') { put(place, page(OWN), 9); await before(place.run); }
    note = await learnNote();
    if (when !== 'an older build read before the note') put(place, page(OWN));
    if (when === 'an older build read after the note') await before(place.run);
    refreshClosed(sqlite, repoRoot);
    if (when !== 'nobody has read yet') expect(await look(place)).toEqual(OPEN);
    for (const next of [place.run, countPrivateNotes, () => reindex(), place.run]) { await next(); if (next !== countPrivateNotes || when !== 'nobody has read yet') expect(await look(place)).toEqual(OPEN); }
    put(place, page(OWN, lines('orchard', 5))); await place.run();
    expect(await look(place, 'orchard')).toEqual(OPEN);
    expect(plan().files.map(({ from }) => from)).toEqual([NOTE_FILE]); // whose the note is, is as certain as ever
    move();
    for (const next of [countPrivateNotes, place.run, () => reindex(), countPrivateNotes]) { await next(); expect([await look(place), await look(place, 'orchard')]).toEqual([OPEN, OPEN]); }
    expect(sourceOf(note)).toContain('ψ/tenants/relic/');
  });

const SHUT: Record<string, { text: string; lost?: boolean }> = {
  "all the note's words": { text: page(NOTE) },
  'other words, while of the first words of the note only a hash is left': { text: page(OWN), lost: true },
};
for (const [where, place] of Object.entries(PLACES)) for (const [what, { text, lost }] of Object.entries(SHUT))
  test(`a page in ${where} with ${what}: closed and counted, and no run and no move takes a row of it out`, async () => {
    note = await learnNote();
    if (lost) { expect((await call('PATCH', `/api/doc/${note}`, { content: 'the keeper said other words' }, headersOf('relic'))).status).toBe(200); fs.unlinkSync(path.join(repoRoot, NOTE_FILE)); }
    put(place, text); await before(place.run);
    refreshClosed(sqlite, repoRoot);
    const rows = () => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(place.row) as Array<{ id: string }>).map(({ id }) => id), made = rows();
    expect(made.length).toBeGreaterThan(0);
    for (const next of [countPrivateNotes, place.run, () => reindex(), () => move(), place.run, countPrivateNotes]) { await next(); expect([rows(), closedAmong(sqlite, rows()).size]).toEqual([made, made.length]); }
  });

// An edit of the page, and the server counts before the next run of its folder: the file has other words than the row by now. Where the row names the note's own file as well, that one may have had the row's words.
const rowsOf = (place: Place) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(place.row) as Array<{ id: string }>).map(({ id }) => id);
const STEPS = { 'a count': countPrivateNotes, 'a run of the notes root': () => reindex(), 'the move': () => move() } as const;
for (const [where, place] of Object.entries(PLACES)) for (const [step, next] of Object.entries(STEPS)) for (const [had, first] of [['other words', page(OWN)], ["all the note's words", page(NOTE)]] as const) {
  const open = had === 'other words' && place.row !== NOTE_FILE, last = step === 'a run of the notes root' && place === PLACES['another folder of the notes root']; // that is the run of its folder
  if (last) continue;
  test(`a page in ${where} with ${had} is edited, and ${step} comes before the next run of its folder: its rows are ${open ? 'open' : 'closed until then'}, and none is taken out`, async () => {
    note = await learnNote();
    put(place, first); await before(place.run);
    const made = rowsOf(place);
    expect(made.length).toBeGreaterThan(0);
    put(place, page(lines('orchard', 5)));
    await next();
    expect([rowsOf(place), closedAmong(sqlite, made).size, (await look(place)).private]).toEqual([made, open ? 0 : made.length, 0]);
    await place.run();
    expect(await look(place, 'orchard')).toEqual(OPEN);
  });
}

test("the note's own file was edited twice, and a run read it in between: its row there is a copy, whatever it says, and with a page of that name in the row's project it is closed and stays", async () => {
  const own = (project: string | null) => { seed({ id: 'learning_2026-12-20_the-tide-at-the-pier_0', sourceFile: NOTE_FILE, createdBy: 'indexer', content: lines('orchard', 5).join('\n'), project }); return rowsOf(PLACES['a project, which the row has in a column']); };
  note = await learnNote();
  write(NOTE_FILE, read(NOTE_FILE).replaceAll('harbour', 'meadow'));
  put(PLACES['a project, which the row has in a column'], page(OWN));
  const kept = own(PROJECT);
  await reindex();
  expect([rowsOf(PLACES['a project, which the row has in a column']), closedAmong(sqlite, kept).size]).toEqual([kept, kept.length]);
  sqlite.query('DELETE FROM oracle_documents WHERE id = ?').run(kept[0]!);
  const gone = own(null);
  refreshClosed(sqlite, repoRoot);
  expect(closedAmong(sqlite, gone).size).toBe(gone.length);
  await reindex();
  expect(rowsOf(PLACES['a project, which the row has in a column'])).toEqual([]);
});

test("a note learned for a project, edited by hand, and a page of its name in the folder of that project: the note is moved, and the page is its owner's", async () => {
  const place = PLACES['a project, which the row has in a column'];
  note = await learnNote(); sqlite.query('UPDATE oracle_documents SET project = ? WHERE id = ?').run(PROJECT, note);
  write(NOTE_FILE, read(NOTE_FILE).replace('Line 3 of', 'The fourth line of'));
  put(place, page(OWN)); await before(place.run);
  expect([plan().files.map(({ from }) => from), plan().left]).toEqual([[NOTE_FILE], []]);
  move();
  expect(sourceOf(note)).toContain('ψ/tenants/relic/');
  expect(await look(place)).toEqual(OPEN);
});
