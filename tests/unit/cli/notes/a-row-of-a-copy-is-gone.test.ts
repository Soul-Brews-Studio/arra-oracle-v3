// A copy of a private note under a name of its own, and the owner took one of its rows away, or gave it other words: the rows that are left have half of the note, and its
// file has all of it. A read by the id of any of them, or by the path, gives the whole file.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, move, repoRoot, root, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { softDeleteLearning, updateLearning } from '@/routes/learn/crud.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/app', NAME = 'ψ/memory/learnings/2026-12-20_kept-aside.md';
const lines = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Line ${from + i} of the harbour page tells how the tide of day ${from + i} was, and the keeper wrote it down with care.`);
const PARTS = [lines(0, 6), lines(6, 12), lines(12, 18)], page = (n: number) => `# A page\n\n${PARTS.slice(0, n).map((part, i) => `## Part ${i}\n\n${part.join('\n')}`).join('\n\n')}\n`;
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const PLACES = {
  'the notes folder': { file: path.join(repoRoot, NAME), row: NAME, run: () => reindex() },
  'a project, which the row has in a column': { file: path.join(ALL, PROJECT, NAME), row: NAME, run: () => runOn(path.join(ALL, PROJECT)) },
  'a project, which the row has in the path': { file: path.join(ALL, PROJECT, NAME), row: `${PROJECT}/${NAME}`, run: () => runOn(ALL) },
} as const;
type Place = (typeof PLACES)[keyof typeof PLACES];
const rows = (place: Place) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(place.row) as Array<{ id: string }>).map(({ id }) => id);
const put = (place: Place, text: string, days = 0) => { const at = new Date(Date.now() - days * 86_400_000); fs.mkdirSync(path.dirname(place.file), { recursive: true }); fs.writeFileSync(place.file, text); fs.utimesSync(place.file, at, at); };
/** What was done before the update, with a build that knew nothing of private spaces. */
async function before(run: () => Promise<unknown>): Promise<void> {
  const list = process.env.ORACLE_PRIVATE_SPACES;
  delete process.env.ORACLE_PRIVATE_SPACES;
  try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
}
const deleted = async (id: string) => expect(await runWithTenant(undefined, () => softDeleteLearning(id))).toMatchObject({ status: 200 }); // DELETE /api/learn/:id
const reworded = async (id: string) => expect(await runWithTenant(undefined, () => updateLearning(id, { pattern: 'the owner said something else here' }))).toMatchObject({ status: 200 }); // PUT
const GONE: Record<string, { parts: number; act: (ids: string[]) => Promise<void> }> = {
  'the first of two rows deleted': { parts: 2, act: ([one]) => deleted(one!) },
  'the second of two rows deleted': { parts: 2, act: ([, two]) => deleted(two!) },
  'one of two rows given other words': { parts: 2, act: ([one]) => reworded(one!) },
  'one of three rows deleted': { parts: 3, act: ([, two]) => deleted(two!) },
  'one of three rows deleted and one given other words': { parts: 3, act: async ([one, two]) => { await deleted(one!); await reworded(two!); } },
};
const learn = async (parts: number) => asBefore(await learnIn('relic', PARTS.slice(0, parts).flat().join('\n')));

beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

for (const [where, place] of Object.entries(PLACES)) for (const [what, { parts, act }] of Object.entries(GONE)) test(`a copy in ${where}, ${what}: closed and counted, through runs and the move`, async () => {
  await learn(parts);
  put(place, page(parts)); await before(place.run);
  const made = rows(place);
  expect(made).toHaveLength(parts);
  await before(() => act(made));
  for (const next of [countPrivateNotes, () => reindex(), place.run, () => move(), countPrivateNotes]) {
    await next();
    expect([closedAmong(sqlite, made).size, countPrivateLeft(sqlite, repoRoot).unsure > 0, await shownTo(undefined, place.row, rows(place), 'harbour')]).toEqual([parts, true, []]);
  }
});

for (const [where, place] of Object.entries(PLACES)) test(`a page in ${where} from before the note, which its owner gave the words of the note, and of which he deleted a row: open`, async () => {
  put(place, `# A page\n\n## Part 0\n\n${PARTS[2]!.map((line) => line.replace('harbour', 'garden')).join('\n')}\n`, 9); await before(place.run);
  await learn(2);
  put(place, page(2)); await before(place.run);
  const made = rows(place).filter((id) => (sqlite.query('SELECT content FROM oracle_fts WHERE id = ?').get(id) as { content: string } | null)?.content.includes('harbour'));
  expect(made.length).toBeGreaterThan(1);
  await before(() => deleted(made[0]!));
  for (const next of [countPrivateNotes, () => reindex(), place.run, () => move(), countPrivateNotes]) { await next(); expect(closedAmong(sqlite, rows(place)).size).toBe(0); }
});
