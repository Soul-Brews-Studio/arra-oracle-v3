// The rows of one file go all or none. A run took out the rows of a mined copy that are wholly the private note's and left its last piece, which has a line of the owner: alone that
// one had too little of the note to stay closed, and was open from the next count on.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, dbPath, move, read, repoRoot, root, runWithTenant, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { softDeleteLearning, updateLearning } from '@/routes/learn/crud.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, EXPORT = path.join(root, 'docs/export'), FILE = 'mine/export/kept.md';
const lines = (n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the harbour page tells how the tide of day ${i} was, and the keeper wrote it down with care.`);
const mine = () => runWithTenant(undefined, () => mineFolder({ dir: EXPORT, dbPath }));
const rows = () => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(FILE) as Array<{ id: string }>).map(({ id }) => id);
const put = (text: string) => { fs.mkdirSync(EXPORT, { recursive: true }); fs.writeFileSync(path.join(EXPORT, 'kept.md'), text); };
const learn = async (n: number) => read(sourceOf(asBefore(await learnIn('relic', lines(n).join('\n'))))!).replace(/^---\n[\s\S]*?\n---\n/, '').trim();
/** The owner's next runs, a count after each, and the move. */
const NEXT = [countPrivateNotes, () => reindex(), countPrivateNotes, mine, countPrivateNotes, () => reindex(), () => move(), countPrivateNotes];

beforeEach(() => { clear(); fs.rmSync(EXPORT, { recursive: true, force: true }); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });
afterAll(() => fs.rmSync(EXPORT, { recursive: true, force: true }));

test.each([10, 16, 24, 40, 120])('a mined copy of a note of %i lines with one line of the owner below: no row of it goes, all are closed and counted', async (n) => {
  put(`${await learn(n)}\n\nseen by me in the archive of last year\n`);
  await mine();
  const made = rows();
  expect(made.length).toBeGreaterThan(1);
  for (const next of NEXT) {
    await next();
    expect([rows(), closedAmong(sqlite, made).size, countPrivateLeft(sqlite, repoRoot).unsure > 0, await shownTo(undefined, FILE, made, 'harbour')]).toEqual([made, made.length, true, []]);
  }
});

test('a mined copy that is the note and nothing else goes with the next run', async () => {
  put(`${await learn(24)}\n`);
  await mine();
  expect(rows().length).toBeGreaterThan(1);
  await reindex();
  expect(rows()).toEqual([]);
});

test('the owner gave a row of a mined copy other words, or took it away: what is left is closed, its file has the whole note', async () => {
  put(`${await learn(24)}\n`);
  const list = process.env.ORACLE_PRIVATE_SPACES;
  delete process.env.ORACLE_PRIVATE_SPACES; // before the update
  let made: string[] = [];
  try {
    await mine(); made = rows();
    expect(made.length).toBeGreaterThan(2);
    expect(await runWithTenant(undefined, () => updateLearning(made[0]!, { pattern: 'the owner said something else here' }))).toMatchObject({ status: 200 });
    expect(await runWithTenant(undefined, () => softDeleteLearning(made[1]!))).toMatchObject({ status: 200 });
  } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  for (const next of NEXT.filter((step) => step !== mine)) { await next(); expect([rows(), closedAmong(sqlite, made).size, await shownTo(undefined, FILE, made, 'harbour')]).toEqual([made, made.length, []]); }
});
