// A file has the id of a private note in its head and other words than the note: its owner wrote the note anew and gave the file another name, or an agent took the file as the
// pattern for a page of its own and left the head as it is. Nobody can tell which. So it is closed to everybody else, counted, and never moved; without the line it is open.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, move, plan, read, repoRoot, root, runWithTenant, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, headersOf, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/app', LEARNED = 'ψ/memory/learnings', NAME = '2026-12-20_the-tide-at-the-pier.md';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`);
const NOTE = lines('harbour', 6), OWN = ['# A page', '', '## One', '', ...lines('garden', 4), '', '## Two', '', ...lines('garden', 9).slice(4)];
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const without = async (run: () => Promise<unknown>) => { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } };
const inProject = { dir: path.join(ALL, PROJECT, LEARNED), row: LEARNED, run: () => runOn(path.join(ALL, PROJECT)) }, inPath = { ...inProject, row: `${PROJECT}/${LEARNED}`, run: () => runOn(ALL) };
const PLACES = {
  'the folder of a project, which the row has in a column': { ...inProject, name: 'copied.md' },
  'the folder of a project, under the name of the note': { ...inProject, name: NAME },
  'the folder of a project, which the row has in the path': { ...inPath, name: 'copied.md' },
  'the notes folder': { dir: path.join(repoRoot, LEARNED), row: LEARNED, run: () => reindex(), name: 'copied.md' },
} as const;
const WHEN = { 'an older build has read': true, 'nobody has read yet': false } as const;
const rows = (file: string) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(file) as Array<{ id: string }>).map(({ id }) => id);

/** A private note of the days before, and the head of its file. */
async function noteOf(...text: string[]): Promise<{ id: string; head: string; body: string }> {
  const id = asBefore(await learnIn('relic', text.join('\n')), `${LEARNED}/${NAME}`), file = read(`${LEARNED}/${NAME}`), at = file.indexOf('\n---\n', 4) + 5;
  expect(file.slice(0, at)).toContain(`arra_id: ${id}`);
  const head = file.slice(0, at).replace(/^arra_(?:space|private): .*\n/gm, ''); // an older build wrote no such line
  write(`${LEARNED}/${NAME}`, head + file.slice(at));
  return { id, head, body: file.slice(at) };
}
const put = (dir: string, name: string, text: string) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), text); };

beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); write(`${LEARNED}/2026-12-01_bread.md`, 'a bread recipe\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

for (const [where, place] of Object.entries(PLACES)) for (const [when, earlier] of Object.entries(WHEN))
  test(`all words of its own, in ${where}, and ${when}: nobody reads it, it is counted and never moved, and without the id it is open`, async () => {
    const { id, head } = await noteOf(...NOTE), file = `${place.row}/${place.name}`, at = path.join(place.dir, place.name), page = `${head}${OWN.join('\n')}\n`, here = place.dir.startsWith(repoRoot);
    put(place.dir, place.name, page);
    if (earlier) { await without(place.run); expect(rows(file).filter((row) => row.startsWith(id)).length).toBeGreaterThan(1); } // that build gave its rows the id of the note
    const closed = async () => {
      expect(await Promise.all([undefined, 'default', '*', 'cedar'].map((who) => shownTo(who, file, rows(file), 'garden')))).toEqual([[], [], [], []]);
      expect([closedAmong(sqlite, rows(file)).size, fs.readFileSync(at, 'utf-8') === page]).toEqual([rows(file).length, true]);
      if (here || rows(file).length) expect(countPrivateLeft(sqlite, repoRoot).unsure).toBeGreaterThan(0); // a page in a project that no index knows is met by nobody but a run, and that says so
    };
    for (const next of [countPrivateNotes, place.run, countPrivateNotes, () => reindex(), place.run]) { await next(); await closed(); }
    expect(plan().files.map(({ from }) => from)).toEqual([`${LEARNED}/${NAME}`]);
    move();
    for (const next of [countPrivateNotes, place.run, () => reindex(), countPrivateNotes]) { await next(); await closed(); }
    expect(sourceOf(id)).toContain('ψ/tenants/relic/');
    // The way out, for a page that is one of the default space's own.
    fs.writeFileSync(at, page.replace(/^arra_id: .*\n/m, '')); await place.run(); countPrivateNotes(); await place.run();
    const now = rows(file).filter((row) => !closedAmong(sqlite, [row]).size);
    expect(now.length).toBeGreaterThan(1);
    expect(await shownTo(undefined, file, now, 'garden')).toEqual(expect.arrayContaining(['search', 'list', ...place.name === NAME ? [] : ['read by id'], ...here ? ['oracle_read by path', 'GET /api/file'] : []]));
  });

const ITS: Record<string, (note: string, head: string) => string> = {
  'the whole note': (note, head) => head + note,
  'the note, and a section of the owner under it': (note, head) => `${head}${note}\n## What I think\n\n${lines('garden', 5).join('\n')}\n`,
  'one line of the note among his own': (_note, head) => `${head}# A page\n\n${NOTE[2]}\n\n## Two\n\n${lines('garden', 6).join('\n')}\n`,
  'no words at all': (_note, head) => head,
};
for (const [where, place] of Object.entries(PLACES)) for (const [what, text] of Object.entries(ITS)) for (const [when, earlier] of Object.entries(WHEN))
  test(`${what}, in ${where}, and ${when}: nobody reads it`, async () => {
    const { head, body } = await noteOf(...NOTE), file = `${place.row}/${place.name}`;
    put(place.dir, place.name, text(body, head));
    if (earlier) await without(place.run);
    for (const next of [countPrivateNotes, place.run, () => reindex(), () => move(), place.run, countPrivateNotes]) {
      await next();
      for (const word of ['harbour', ...what === 'no words at all' ? [] : ['garden']]) expect([word, await shownTo(undefined, file, rows(file), word)]).toEqual([word, []]);
    }
  });

test("other words under the note's own name, in another folder of the notes root: the note, edited and put elsewhere", async () => {
  const { head } = await noteOf(...NOTE), file = `${LEARNED}/app/${NAME}`;
  write(file, `${head}${OWN.join('\n')}\n`);
  for (const next of [countPrivateNotes, () => reindex(), countPrivateNotes]) { await next(); expect(await shownTo(undefined, file, rows(file), 'garden')).toEqual([]); }
});

test('a short note is its few words, and its title may be all of them: a page with these is the note and goes with it, one with other words and another title stays', async () => {
  const { head } = await noteOf('the code is 4711'), files = { words: `${LEARNED}/one.md`, title: `${LEARNED}/two.md`, own: `${LEARNED}/three.md` }, page = `${OWN.join('\n')}\n`;
  expect(head).toContain('title: the code is 4711');
  write(files.words, `${head}the code is 4711\n`); write(files.title, head + page); write(files.own, head.replace('title: the code is 4711', 'title: a page') + page);
  for (const next of [countPrivateNotes, () => reindex(), countPrivateNotes, () => move(), () => reindex(), countPrivateNotes]) {
    await next();
    for (const [file, word] of [[files.words, '4711'], [files.title, '4711'], [files.own, 'garden']] as const) expect([file, await shownTo(undefined, file, rows(file), word)]).toEqual([file, []]);
    expect(fs.existsSync(path.join(repoRoot, files.own))).toBe(true);
  }
});

test('a caller changed the words of the note and its file is gone: nobody knows what it said, and the id is enough', async () => {
  const { id, head } = await noteOf(...NOTE), file = `${LEARNED}/copied.md`;
  expect((await call('PATCH', `/api/doc/${id}`, { content: 'the keeper said other words' }, headersOf('relic'))).status).toBe(200);
  fs.unlinkSync(path.join(repoRoot, LEARNED, NAME)); write(file, `${head}${OWN.join('\n')}\n`);
  for (const next of [countPrivateNotes, () => reindex(), countPrivateNotes]) { await next(); expect(await shownTo(undefined, file, rows(file), 'garden')).toEqual([]); }
});
