// Text of a private note in every place it was ever found in. The question is always the same: is it closed to the others AND
// counted? `zircon` is the private word; whoever finds it who is not the space itself has found a leak.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, fileOf, longText, move, oldNote, oldTrace, own, repoRoot, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { handleRead } from '@/tools/read.ts';
import { handleSearch } from '@/tools/search.ts';

const ID = 'learning_2026-12-03_mossgate', FILE = fileOf(ID), PROJECT = 'github.com/acme/app';
const EDIT = 'The zircon password of the keeper is made up and long enough here, for this test.';
const total = () => { const { copies, files, unsure, distilled, quotes } = countPrivateLeft(dbMod.sqlite, repoRoot) as unknown as Record<string, number>; return copies! + files! + unsure! + (distilled ?? 0) + quotes!; };
const copy = (id: string, sourceFile: string, content: string, createdBy = 'indexer') => { seed({ id, sourceFile, createdBy, content }); return id; };
const ask = async (space: string | undefined, args: Record<string, unknown>) => toolJson(await runWithTenant(space, () => ('query' in args ? handleSearch : handleRead)(toolContext(), args as never))).out as { results?: Array<{ id: string }>; content?: string };

interface Place { rows?: string[]; files?: string[] }
const PLACES: Record<string, () => Place> = {
  'a section added by hand, read by an old index run': () => {
    oldNote(ID, longText('mossgate')); write(FILE, `${longText('mossgate')}\n\n## Added later\n\n${EDIT}\n`);
    return { rows: [copy(`${ID}_1`, FILE, `mossgate - Added later: ${EDIT}`)], files: [FILE] };
  },
  'the file written whole anew, read by an old index run': () => {
    oldNote(ID, longText('mossgate')); write(FILE, longText('zircon'));
    return { rows: [copy(`${ID}_0`, FILE, longText('zircon'))], files: [FILE] };
  },
  'an id somebody chose, the file edited': () => {
    const file = 'ψ/memory/learnings/plan.md';
    seed({ id: 'my-plan', sourceFile: file, createdBy: 'plugin:x', content: 'mossgate plan', file: true }); own('my-plan'); write(file, longText('zircon'));
    return { rows: [copy('learning_plan_0', file, longText('zircon'))], files: [file] };
  },
  'the note\'s id, a project path and a state of the text in between': () => {
    oldNote(ID, 'the first mossgate words\n'); write(FILE, `---\narra_id: ${ID}\n---\n\nall new words, by hand\n`);
    return { rows: [copy(`${ID}_0`, `${PROJECT}/${FILE}`, EDIT)] };
  },
  'the note\'s dated file name in a mined folder': () => {
    oldNote(ID, 'the first mossgate words\n');
    return { rows: [copy('mine_a__chunk_0', `mine/learnings/${path.basename(FILE)}`, EDIT, 'mine')] };
  },
  'the file under a new name': () => {
    oldNote(ID, longText('zircon')); fs.renameSync(path.join(repoRoot, FILE), path.join(repoRoot, 'ψ/memory/learnings/renamed.md'));
    return { files: ['ψ/memory/learnings/renamed.md'] };
  },
  'a second file with the text beside it, and one among the retrospectives': () => {
    oldNote(ID, longText('zircon'));
    const files = ['ψ/memory/learnings/2026-12-03_mossgate copy.md', 'ψ/memory/retrospectives/x.md'];
    for (const file of files) write(file, longText('zircon'));
    return { files };
  },
  'a second file with nearly all of the text': () => {
    oldNote(ID, longText('zircon')); write('ψ/memory/learnings/nearly.md', `${longText('zircon')}\nand one more line by hand\n`);
    return { files: ['ψ/memory/learnings/nearly.md'] };
  },
  'a note distilled from two traces of two spaces': () => {
    const id = 'learning_2026-12-02_dist';
    oldTrace('a', 'relic', []); oldTrace('b', 'cedar', []); seed({ id, sourceFile: fileOf(id), createdBy: 'oracle_learn', content: EDIT, file: true });
    dbMod.sqlite.query('UPDATE trace_log SET distilled_to_id = ?').run(id);
    return { rows: [id], files: [fileOf(id)] };
  },
  'a note distilled an hour before its trace says so': () => {
    const id = 'learning_2026-12-02_dist';
    oldTrace('a', 'relic', []); seed({ id, sourceFile: fileOf(id), createdBy: 'oracle_learn', content: EDIT, file: true });
    dbMod.sqlite.query('UPDATE trace_log SET distilled_to_id = ?, distilled_at = ?').run(id, 1000 + 3_600_000);
    return { rows: [id], files: [fileOf(id)] };
  },
};
const sqliteForget = () => dbMod.sqlite.exec("DELETE FROM settings WHERE key = 'private_closed_notes'");
beforeEach(async () => { clear(); for (const n of [1, 2, 3, 4]) write(`ψ/memory/learnings/open-${n}.md`, `open words of default, number ${n}\n`); await reindex(); });

/** Nobody but the space finds the word, or reads the row or the file. */
async function closedToOthers({ rows = [], files = [] }: Place): Promise<void> {
  for (const space of [undefined, 'default', '*', 'cedar']) {
    expect([space, (await ask(space, { query: 'zircon', mode: 'fts', limit: 20 })).results ?? []]).toEqual([space, []]);
    for (const id of rows) expect([space, id, (await ask(space, { id })).content ?? '']).toEqual([space, id, '']);
    for (const file of files) expect([space, file, (await ask(space, { file })).content ?? '']).toEqual([space, file, '']);
  }
}

for (const [name, make] of Object.entries(PLACES)) test(`${name}: closed and counted, before the move, after it and after an index run`, async () => {
  const place = make();
  sqliteForget(); // the rows are from an older build, and that one made no list
  expect(total()).toBeGreaterThan(0);
  await closedToOthers(place);
  move();
  await closedToOthers(place);
  const still = () => [...(place.rows ?? []).filter((id) => sourceOf(id) !== undefined && [...closedAmong(dbMod.sqlite, [id])].length), ...(place.files ?? []).filter((file) => fs.existsSync(path.join(repoRoot, file)))];
  if (still().length) expect([still(), total() > 0]).toEqual([still(), true]); // what is left is counted
  await reindex();
  await closedToOthers(place);
  if (still().length) expect(total()).toBeGreaterThan(0); // a row of a file that is not here goes with the index run, as before
});

test('a renamed file, and nothing else is there with the text: certain, so it moves, and the space reads its note again', async () => {
  PLACES['the file under a new name']!();
  expect(move().moved).toBe(1);
  expect(fs.existsSync(path.join(repoRoot, 'ψ/memory/learnings/renamed.md'))).toBe(false);
  expect((await ask('relic', { id: ID })).content).toContain('zircon');
  expect(total()).toBe(0);
});

test('the job list of a space does not name a closed note', async () => {
  const { jobFilter } = await import('@/indexer/jobs-shown.ts');
  oldNote('learning_2026-12-05_jobs', 'the mossgate words of the jobs, long enough to be compared\n');
  seed({ id: 'learning_2026-12-05_jobs_0', sourceFile: 'github.com/acme/app/ψ/memory/learnings/2026-12-05_jobs.md', createdBy: 'indexer', content: 'other words under the same name and id, long enough too' });
  seed({ id: 'open_1', sourceFile: 'ψ/memory/learnings/open.md', createdBy: 'indexer', content: 'an open page' });
  refreshClosed(dbMod.sqlite, repoRoot);
  const shown = jobFilter(dbMod.sqlite, 'default')!;
  expect([shown('learning_2026-12-05_jobs_0'), shown('learning_2026-12-05_jobs_0__chunk_2'), shown('open_1')]).toEqual([false, false, true]);
});
