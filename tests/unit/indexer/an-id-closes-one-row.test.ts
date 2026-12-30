// Whoever posts a row chooses its id, and whoever reads a page can copy a line of it. A row of a caller with the id of a private note and a line of the owner's page, brought to the name of that
// page, closes nothing but itself: also when the private space gave its note other words or deleted it, and the words of the two cannot be compared any more.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learnBefore, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, repoRoot, root, sourceOf } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { softDeleteLearning, updateLearning } from '@/routes/learn/crud.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/one', PAGE = 'ψ/memory/learnings/2026-12-03_hill.md', count = () => refreshClosed(sqlite, repoRoot);
const FIRST = 'the hillmark stands above the harbour', NOTE = 'the ferrymark leaves the pier before the sun is up\nits rope is wet and heavy in the cold of the morning';
/** A page as a learn tool writes it: each line of a caller's note with its first line stands in it as well. */
const HILL = `---\ntitle: ${FIRST}\n---\n\n# ${FIRST}\n\n${FIRST}\nand the path goes round it twice before it comes to the gate\n\n---\n*Added via Oracle Learn*\n`;
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

const inRelic = (act: () => { status: number }) => expect(runWithTenant('relic', act).status).toBe(200), fileOf = (note: string) => path.join(repoRoot, sourceOf(note)!);
/** What a private space does with its own note any day. */
const SINCE: Record<string, (note: string) => void> = {
  'nothing': () => {},
  'gave it other words': (note) => inRelic(() => updateLearning(note, { pattern: 'other words since' } as never)),
  'deleted it': (note) => inRelic(() => softDeleteLearning(note)),
  'gave it other words, and its file others by hand': (note) => { inRelic(() => updateLearning(note, { pattern: 'other words since' } as never)); fs.writeFileSync(fileOf(note), 'and quite others here\n'); },
  'deleted it, and its file is gone': (note) => { const file = fileOf(note); inRelic(() => softDeleteLearning(note)); fs.unlinkSync(file); },
};
const PLACES: Array<[string, string | null, () => Promise<unknown>]> = [
  ['in the notes folder', null, () => reindex()],
  ['in the folder of a project', PROJECT, () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, PROJECT), append: true, backup: false }))],
];
const IDS: Array<(note: string) => string> = [(note) => `default:${note}`, (note) => `${note}_1`, (note) => `${note}__chunk_0`];

for (const [where, project, run] of PLACES) for (const [since, change] of Object.entries(SINCE)) for (const first of ['the row', 'the note']) test(`a caller's row with the id of a private note and a line of the owner's page ${where}; the private space did this with its note: ${since}; ${first} came first: the page stays open`, async () => {
  const note = await learnBefore('relic', NOTE), at = path.join(project ? path.join(ALL, project) : repoRoot, PAGE); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, HILL); await run();
  if (first === 'the note') change(note);
  count();
  const ids = (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').all(PAGE) as Array<{ id: string }>).map(({ id }) => id);
  const open = async () => [ids.length, closedAmong(sqlite, ids).size, closedFiles(sqlite, [PAGE], 'default').size, (await shownTo(undefined, PAGE, ids, 'hillmark')).filter((door) => door !== 'oracle_verify')], before = await open();
  expect(before).toEqual([1, 0, 0, expect.arrayContaining(['read by id', 'search', 'list'])]);
  for (const idFor of IDS) {
    const id = idFor(note), made = await call('POST', '/api/learn', { id, pattern: FIRST });
    const brought = made.status === 200 && await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { sourceFile: PAGE, ...(project ? { project } : {}) }); count();
    if (first === 'the row') expect([id, brought && brought.status]).toEqual([id, id.includes('__chunk_') && !brought ? false : 200]); // later his row is closed by its id, and he cannot bring it anywhere
    expect([id, await open()]).toEqual([id, before]);
  }
  if (first === 'the row') change(note);
  count();
  expect(await open()).toEqual(before);
});
