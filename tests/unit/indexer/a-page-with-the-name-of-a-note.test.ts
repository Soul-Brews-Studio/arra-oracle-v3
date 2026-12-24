// One day and the same first words give two files one name. A page in the folder of a project has the name of an old private note, and words of its own: it stays open when the private space gives
// its note other words or deletes it. When the page is gone, its rows are all there is of it: what lies under that name in the notes folder takes none of them away.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asBefore, learnIn, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, count as counted, dbMod, longText, read, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { softDeleteLearning, updateLearning } from '@/routes/learn/crud.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/one', PAGE = 'ψ/memory/learnings/2026-12-03_hill.md', AT = path.join(ALL, PROJECT, PAGE);
const NOTE = 'the ferrymark leaves the pier before the sun is up\nits rope is wet and heavy in the cold of the morning', HILL = `${longText('hillmark')}\n`, count = () => refreshClosed(sqlite, repoRoot);
const run = () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, PROJECT), append: true, backup: false }));
const rowsOf = () => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND COALESCE(tenant_id, 'default') = 'default' ORDER BY id").all(PAGE) as Array<{ id: string }>).map(({ id }) => id);
const page = async (text: string) => { fs.mkdirSync(path.dirname(AT), { recursive: true }); fs.writeFileSync(AT, text); await run(); };
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

const DID: Record<string, (note: string) => unknown> = {
  'gave its note other words': (note) => updateLearning(note, { pattern: 'other words since' } as never), 'deleted its note': (note) => softDeleteLearning(note),
};
for (const [what, act] of Object.entries(DID)) {
  test(`the private space ${what}: a page with its name and other words stays open`, async () => {
    const note = asBefore(await learnIn('relic', NOTE), PAGE); await page(HILL); count();
    const ids = rowsOf(), open = async () => [ids.length > 1, closedAmong(sqlite, ids).size, closedFiles(sqlite, [`${PROJECT}/${PAGE}`], 'default').size, (await shownTo(undefined, `${PROJECT}/${PAGE}`, ids, 'hillmark')).filter((door) => door !== 'oracle_verify')], before = await open();
    expect(before).toEqual([true, 0, 0, expect.arrayContaining(['search', 'list'])]);
    runWithTenant('relic', () => act(note)); count();
    expect(await open()).toEqual(before);
  });
  test(`the private space ${what}: a copy of the note in a project stays closed, under its name and under another, also when the file of the note is gone`, async () => {
    const note = asBefore(await learnIn('relic', NOTE), PAGE), OTHER = PAGE.replace('hill', 'other'), text = read(PAGE).replace(/^---\n[^]*?\n---\n/, ''); await page(text); fs.writeFileSync(AT.replace('hill', 'other'), text); await run(); count();
    const ids = [...rowsOf(), ...(sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').all(OTHER) as Array<{ id: string }>).map(({ id }) => id)];
    const shown = async () => [ids.length, closedAmong(sqlite, ids).size, await shownTo(undefined, `${PROJECT}/${PAGE}`, ids, 'ferrymark'), await shownTo(undefined, `${PROJECT}/${OTHER}`, ids, 'ferrymark')];
    expect(await shown()).toEqual([2, 2, [], []]);
    runWithTenant('relic', () => act(note)); count();
    expect(await shown()).toEqual([2, 2, [], []]);
    fs.unlinkSync(path.join(repoRoot, PAGE)); count();
    expect(await shown()).toEqual([2, 2, [], []]);
  });
}

/** How a private note comes to lie under the name of the page. */
const HAS = 'the private space has an old note of that name', WAYS: Record<string, () => Promise<unknown>> = {
  [HAS]: async () => asBefore(await learnIn('relic', NOTE), PAGE),
  'somebody learns the words of a private note under that name, and brings his row away': async () => {
    asBefore(await learnIn('relic', NOTE)); const { status, body } = await call('POST', '/api/learn', { pattern: NOTE, sourceFile: PAGE });
    expect([status, (await call('PUT', `/api/learn/${encodeURIComponent(String(body.id))}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' })).status]).toEqual([200, 200]);
  },
  'somebody learns them there with the words of the page as their source, and brings his row away': async () => {
    asBefore(await learnIn('relic', NOTE)); const { status, body } = await call('POST', '/api/learn', { pattern: NOTE, sourceFile: PAGE, source: HILL });
    expect([status, (await call('PUT', `/api/learn/${encodeURIComponent(String(body.id))}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' })).status]).toEqual([200, 200]);
  },
  'somebody learns them there together with the words of the page, and brings his row away': async () => {
    asBefore(await learnIn('relic', NOTE)); const { status, body } = await call('POST', '/api/learn', { pattern: `${NOTE}\n\n${HILL}`, sourceFile: PAGE });
    expect([status, (await call('PUT', `/api/learn/${encodeURIComponent(String(body.id))}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' })).status]).toEqual([200, 200]);
  },
  'a file with the id of a private note in its head lies there, and other words': async () => { const id = asBefore(await learnIn('relic', NOTE)); write(PAGE, `---\ntitle: x\narra_id: ${id}\n---\n\nother words of whoever put it there, a line that is long enough\n`); },
};
/** The rows of the page are of its old words: it is gone, or was edited since the last run read it. */
const STATES: Record<string, () => void> = {
  'the page is gone': () => fs.unlinkSync(AT), 'the folder of the project is gone': () => fs.rmSync(path.join(ALL, PROJECT), { recursive: true }), 'the page was edited since': () => fs.writeFileSync(AT, `${longText('hollowmark')}\n`),
};
for (const [how, lay] of Object.entries(WAYS)) for (const [state, act] of Object.entries(STATES)) for (const first of ['the page', 'the note']) test(`${state}, and ${how}; ${first} was first: neither an index run nor the move takes its rows away, and nobody but the private space can close them`, async () => {
  if (first === 'the note') await lay();
  await page(HILL); const ids = rowsOf().filter((id) => id.startsWith(`learning_${PAGE.replace('.md', '')}`));
  act();
  if (first === 'the page') await lay();
  count();
  // On the very path of a private note's file no row is believed, whatever it says. A file somebody else wrote there takes nothing from the page: the words of its rows are no part of the note.
  const now = async () => [counted('relic').copies, closedAmong(sqlite, ids).size, (await shownTo(undefined, PAGE, ids, 'hillmark')).filter((door) => door === 'search' || door === 'list')];
  const should = how === HAS ? [0, ids.length, []] : [0, 0, ['search', 'list']];
  expect([ids.length > 1, await now()]).toEqual([true, should]);
  await reindex(); await runWithTenant(undefined, () => runOracleReindex({ repoRoot, append: true, backup: false })); count();
  expect([rowsOf().filter((id) => ids.includes(id)), await now()]).toEqual([ids, should]);
});

test('a page quotes one line of a private note and is gone: a file with the note and the words of the page, which nobody has written there, closes its row to nobody', async () => {
  const lines = ['the ferrymark leaves the pier before the sun is up', 'its rope is wet and heavy in the cold of the morning', 'two men carry the lamp and a third one counts the crates', 'the tide turns at seven and nobody waits for the last cart', 'a gull sits on the mast until the bell rings twice'], TEXT = `# Hill\n\nthe hillmark stands over the valley\n${lines[1]}\n`;
  asBefore(await learnIn('relic', lines.join('\n'))); await page(TEXT); const ids = rowsOf(); fs.unlinkSync(AT); count();
  expect([ids.length, closedAmong(sqlite, ids).size]).toEqual([1, 0]);
  const { status, body } = await call('POST', '/api/learn', { pattern: `${lines.join('\n')}\n\n${TEXT}`, sourceFile: PAGE });
  expect([status, (await call('PUT', `/api/learn/${encodeURIComponent(String(body.id))}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' })).status]).toEqual([200, 200]);
  for (const act of [async () => {}, reindex]) { await act(); count(); expect([rowsOf().filter((id) => ids.includes(id)), closedAmong(sqlite, ids).size, closedFiles(sqlite, [PAGE], 'default').size]).toEqual([ids, 0, 1]); }
});

test('a run of an older build read the note itself for the default space, with the project it was learned for: that row has its words, and goes', async () => {
  asBefore(await learnIn('relic', longText('ferrymark')), PAGE); write(PAGE, read(PAGE).replace(/^arra_(space|private): .*\n/gm, '')); // as an older build wrote it
  const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await reindex(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  sqlite.query("UPDATE oracle_documents SET project = ? WHERE source_file = ? AND COALESCE(tenant_id, 'default') = 'default'").run(PROJECT, PAGE); count();
  expect([rowsOf().length > 1, counted('relic').copies]).toEqual([true, rowsOf().length]);
  await reindex();
  expect(rowsOf()).toEqual([]);
});
