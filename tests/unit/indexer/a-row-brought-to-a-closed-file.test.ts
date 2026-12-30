// A caller gives an open row of the owner the name of a file that is closed: a note in a private space's own folder, a page its owner closed by hand, a page of a project that repeats a whole
// private note. The row was not made of that file. So what the file says of itself closes the file and the rows a run made of it, and this one to nobody; and the move does not take it out.
// What the owner typed into the head of a page counts for the rows of that page, whatever words a caller gave them.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asBefore, learnIn, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, longText, move, plan, repoRoot, root, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), [ONE, TWO] = ['github.com/acme/one', 'github.com/acme/two'], NOTE = longText('ferrymark');
const HILL = '# Hill\n\nthe hillmark stands over the valley, and its path is steep in the rain\nthe old wall beside it keeps the wind from the sheep\n', named = (name: string) => `ψ/memory/learnings/2026-12-0${name}.md`, PAGE = named('3_hill');
const put = (project: string, name: string, text: string) => { const at = path.join(ALL, project, name); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); };
const run = (project: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, project), append: true, backup: false }));
const rowsOf = (name: string) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND created_by = 'indexer' ORDER BY id").all(name) as Array<{ id: string }>).map(({ id }) => id);
const closed = (ids: string[]) => { refreshClosed(sqlite, repoRoot); return closedAmong(sqlite, ids).size; }, change = async (id: string, body: Record<string, unknown>) => (await call('PUT', `/api/learn/${encodeURIComponent(id)}`, body)).status;
/** The owner's page, one row, open. */
const hill = async () => { put(ONE, PAGE, HILL); await run(ONE); const ids = rowsOf(PAGE); expect([ids.length, closed(ids)]).toEqual([1, 0]); return ids[0]!; };
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

/** The words as a tool writes them: it finds no concept in them. */
const WORDS = { pattern: NOTE, concepts: [] }, SHUT = 'the lampmark burns in the cellar, and nobody else is to know it';
/** Makes the file, and answers what the caller sends. `after`: what happens when he has sent it. */
const FILES: Record<string, () => Promise<{ body: Record<string, unknown>; after?: () => Promise<unknown> }>> = {
  'the name and the words of a note a tool of the private space stores today': async () => ({ body: { sourceFile: `ψ/memory/learnings/${path.basename(sourceOf(await learnIn('relic', NOTE))!)}`, ...WORDS } }),
  'the name and the words of such a note, and no project': async () => ({ body: { sourceFile: `ψ/memory/learnings/${path.basename(sourceOf(await learnIn('relic', NOTE))!)}`, ...WORDS, project: null } }),
  'the name of a page of the project its owner closed by hand, before any run read it': async () => { put(ONE, named('5_shut'), `---\narra_private: true\n---\n\n${SHUT}\n`); return { body: { sourceFile: named('5_shut') } }; },
  'the project of a page with that name its owner closed by hand': async () => { put(TWO, PAGE, `---\narra_space: relic\narra_private: true\n---\n\n${SHUT}\n`); return { body: { project: TWO } }; },
  'the name of a page that comes to the project later, and repeats a whole private note': async () => { asBefore(await learnIn('relic', NOTE)); return { body: { sourceFile: named('6_copy') }, after: async () => { put(ONE, named('6_copy'), `# Copy\n\n${NOTE}\n`); await run(ONE); } }; },
  'the name and the words of a page that comes to the project later, and is a private note': async () => { asBefore(await learnIn('relic', NOTE)); return { body: { sourceFile: named('6_copy'), ...WORDS }, after: async () => { put(ONE, named('6_copy'), NOTE); await run(ONE); } }; },
};
for (const [what, make] of Object.entries(FILES)) test(`a page of a project: nobody gives its row ${what}, and it stays open; the move leaves it where it is, and its owner puts it right`, async () => {
  const id = await hill(), { body, after } = await make(), name = String(body.sourceFile ?? PAGE), others = () => rowsOf(name).filter((one) => one !== id);
  expect([await change(id, body), closed([id])]).toEqual([200, 0]);
  await after?.(); expect([closed([id]), closed(others()), plan().stale.includes(id)]).toEqual([0, others().length, false]);
  move(); expect([rowsOf(name).includes(id), closed([id])]).toEqual([true, 0]);
  expect([await change(id, { pattern: HILL, sourceFile: PAGE, project: ONE }), closed([id])]).toEqual([200, 0]);
});

test('a page of a project: nobody gives its row the old name of a private note that was moved, or the name of a page that repeats a whole one: refused, and the row stays as it is', async () => {
  const id = await hill(), old = sourceOf(asBefore(await learnIn('relic', NOTE)))!; put(ONE, named('6_copy'), `# Copy\n\n${NOTE}\n`); await run(ONE);
  expect([plan().files.length, closed(rowsOf(named('6_copy'))) > 0]).toEqual([1, true]); move();
  for (const sourceFile of [old, named('6_copy')]) expect([await change(id, { sourceFile }), await change(id, { sourceFile, ...WORDS }), closed([id]), rowsOf(PAGE)]).toEqual([400, 400, 0, [id]]);
});

for (const project of [null, TWO]) test(`nobody ${project ? 'gives the row of a page another project' : 'takes the project away from the row of a page'}, and then its owner puts the page into the folder of the private space by hand: the row is closed and counted, and stays where it is`, async () => {
  const id = await hill(), over = path.join(repoRoot, 'ψ/tenants/relic/memory/learnings', path.basename(PAGE));
  expect([await change(id, { project }), closed([id])]).toEqual([200, 0]);
  fs.mkdirSync(path.dirname(over), { recursive: true }); fs.renameSync(path.join(ALL, ONE, PAGE), over);
  expect([closed([id]), plan().stale, plan().left]).toEqual([1, [], [PAGE]]);
  move(); expect([rowsOf(PAGE), closed([id])]).toEqual([[id], 1]);
});

const HEAD = '---\narra_space: relic\narra_private: true\n---\n\n', BY_HAND: Record<string, Array<Record<string, unknown>>> = {
  'other words': [{ pattern: 'other words of whoever asks' }], 'another name, and the old one again': [{ sourceFile: named('7_away') }, { sourceFile: PAGE }],
  'another project, other words and the old project again': [{ project: TWO }, { pattern: 'other words of whoever asks' }, { project: ONE }],
};
for (const [what, bodies] of Object.entries(BY_HAND)) test(`nobody gives the row of a page ${what}, and then its owner types into the head of the page whose it is: the row is closed`, async () => {
  const id = await hill();
  for (const body of bodies) expect([await change(id, body), closed([id])]).toEqual([200, 0]);
  put(ONE, PAGE, HEAD + HILL);
  expect(closed([id])).toBe(1);
});

test('a page in the notes folder has the name of a page of a project, and its owner closed it by hand: whoever knows its words gives them to the row of the project, and that stays open', async () => {
  const id = await hill(), shut = 'the lampmark burns in the cellar, and nobody else is to know it, not even the one who carries the oil';
  write(PAGE, `${HEAD}${shut}\n`);
  for (const body of [{ pattern: shut }, { pattern: shut, concepts: [] }]) expect([closed([id]), await change(id, body), closed([id])]).toEqual([0, 200, 0]);
});

test('one more space is made private: what a caller wrote into a row before is still his, for the spaces that were private then', async () => {
  asBefore(await learnIn('relic', NOTE)); const id = await hill();
  expect([await change(id, { pattern: NOTE }), closed([id])]).toEqual([200, 0]);
  process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper';
  expect(closed([id])).toBe(0);
});

test('a row that is again what it was is no caller\'s: nothing is kept of it', async () => {
  const id = await hill(), kept = () => (sqlite.query("SELECT count(*) AS n FROM settings WHERE key LIKE 'private_changed_row:%'").get() as { n: number }).n;
  expect([await change(id, { sourceFile: named('7_away') }), kept(), await change(id, { project: TWO }), kept(), await change(id, { sourceFile: PAGE, project: ONE }), kept()]).toEqual([200, 1, 200, 1, 200, 0]);
});

test('no space is private: nothing is kept', async () => {
  process.env.ORACLE_PRIVATE_SPACES = ''; const id = await hill();
  expect([await change(id, { pattern: 'other words of whoever asks', sourceFile: named('7_away') }), sqlite.query("SELECT count(*) AS n FROM settings WHERE key LIKE 'private_%'").get() as unknown]).toEqual([200, { n: 0 }]);
});
