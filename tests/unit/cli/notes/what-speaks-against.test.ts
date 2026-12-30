// One sign at a time that a file or a row is not, or may not be, the private note's: each alone keeps it where it is. And the
// numbers: each kind of thing that is left adds to the count by itself.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, count, dbMod, dbPath, exists, fileOf, longText, move, oldNote, oldTrace, own, plan, read, repoRoot, root, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { found, reindex } from '@tests/_support/space-notes-kit.ts';
import { heldPath } from '@/cli/notes/journal.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { settleHeld } from '@/cli/notes/take-away.ts';
import { removeVectors } from '@/cli/notes/vector-step.ts';
import { writeHandoffFile } from '@/knowledge/handoff.ts';

const { sqlite } = dbMod, H = 3_600_000, ID = 'learning_2026-12-03_mossgate', FILE = fileOf(ID), PROJECT = 'github.com/acme/app';
const left = () => countPrivateLeft(sqlite, repoRoot);
const at = (id: string, ms: number, columns = 'created_at = ?1, updated_at = ?1, indexed_at = ?1') => sqlite.query(`UPDATE oracle_documents SET ${columns} WHERE id = ?2`).run(ms, id);
const aged = (file: string, ms: number) => fs.utimesSync(path.join(repoRoot, file), new Date(ms), new Date(ms));
const copy = (id: string, sourceFile: string, content: string) => seed({ id, sourceFile, createdBy: 'indexer', content });
const dist = (id: string, file: boolean) => { seed({ id, sourceFile: fileOf(id), createdBy: 'oracle_learn', content: 'distilled words', file }); sqlite.query('UPDATE trace_log SET distilled_to_id = ?').run(id); };
beforeEach(clear);

test('counted: a distilled note whose space is not certain', () => {
  oldTrace('a', 'relic', []); oldTrace('b', 'cedar', []); dist('learning_2026-12-02_dist', true);
  expect(left()).toMatchObject({ copies: 0, files: 0, unsure: 1 });
});
test('counted: a distilled row still to hand over, whose file is gone', () => {
  oldTrace('a', 'relic', []); dist('learning_2026-12-02_dist', false);
  expect(plan().rowsOnly).toHaveLength(1);
  expect(left()).toMatchObject({ copies: 1, files: 0 });
});
test('counted: a file that is there again under the old name, with other words', () => {
  oldNote(ID, 'the mossgate words\n'); move();
  expect(left()).toMatchObject({ copies: 0, files: 0, unsure: 0 });
  write(FILE, 'other words\n');
  expect(left()).toMatchObject({ copies: 0, files: 0, unsure: 1 });
});
test('counted: handoffs from before this build; one written since is not', () => {
  const dir = path.join(repoRoot, 'ψ/inbox/handoff');
  writeHandoffFile(dir, 'an old handoff\n', 'old', new Date(Date.now() - 5 * H));
  move();
  const later = new Date(Date.now() + 60_000), file = writeHandoffFile(dir, 'a new one of default\n', 'new', later);
  fs.utimesSync(file, later, later); // Linux gives a file a time some milliseconds behind the clock, which is before the move of just now
  expect(left().handoffs).toBe(1);
});

test('a row with the id of the note and no words to compare: not certain, closed and counted', () => {
  oldNote(ID, 'the mossgate words\n'); copy(`${ID}_0`, `${PROJECT}/${FILE}`, '');
  expect(plan().alike).toEqual([`${ID}_0`]);
  move();
  expect(sourceOf(`${ID}_0`)).toBeDefined();
});
test('a row that was indexed before the note was written is no copy of it, whatever its id and words say', () => {
  oldNote(ID, 'the mossgate words\n'); copy(`${ID}_0`, `${PROJECT}/${FILE}`, 'the mossgate words\n');
  at(ID, Date.now()); at(`${ID}_0`, Date.now() - 4 * H);
  expect([plan().alike, plan().stale]).toEqual([[], []]);
  move();
  expect(sourceOf(`${ID}_0`)).toBeDefined();
});
test('nor is a row whose file is older than the note, though it was indexed later', () => {
  const file = `${PROJECT}/${FILE}`;
  oldNote(ID, 'the mossgate words\n'); copy(`${ID}_0`, file, 'the mossgate words\n'); write(file, 'the mossgate words\n');
  at(ID, Date.now()); at(`${ID}_0`, Date.now()); aged(file, Date.now() - 4 * H);
  expect([plan().alike, plan().stale]).toEqual([[], []]);
});
test('the whole text under a name of its own, and the file is here: closed and counted, not taken out', () => {
  const file = 'ψ/memory/retrospectives/2026-12/03/copy.md';
  oldNote(ID, longText('mossgate')); copy('retro_copy_0', file, longText('mossgate')); write(file, longText('mossgate'));
  move();
  expect([sourceOf('retro_copy_0'), exists(file), left().unsure > 0]).toEqual([file, true, true]);
});
test('the note was edited by hand: only a later row, of 40 letters or more, is known by what the note\'s row still holds', () => {
  const words = longText('mossgate').slice(0, 300), short = 'mossgate lantern';
  copy(`${ID}_1`, FILE, words); // before the note
  oldNote(ID, longText('mossgate')); write(FILE, 'written whole anew by hand\n');
  copy(`${ID}_2`, FILE, short); copy(`${ID}_3`, FILE, words);
  move();
  expect([1, 2, 3].map((n) => sourceOf(`${ID}_${n}`) !== undefined)).toEqual([true, true, false]);
});

test('default\'s own file is older than the private row that has its name: an index run goes on reading it', async () => {
  write(FILE, longText('harbour')); aged(FILE, Date.now() - 5 * H);
  await reindex(); sqlite.query('UPDATE oracle_documents SET indexed_at = ?').run(Date.now() - 4 * H);
  sqlite.query("DELETE FROM oracle_documents WHERE id = ?").run(ID);
  seed({ id: ID, sourceFile: FILE, createdBy: 'oracle_learn', content: 'a private remark' }); own(ID); at(ID, Date.now() - 2 * H);
  await reindex();
  expect(found('harbour', 'default').length).toBeGreaterThan(0);
  expect(plan().files).toEqual([]);
});
test('another space had the file in its index before the note: the file stays and is counted', () => {
  oldNote(ID, 'the mossgate words\n'); copy(`${ID}_0`, FILE, 'the mossgate words\n');
  at(ID, Date.now()); at(`${ID}_0`, Date.now() - 4 * H, 'indexed_at = ?1');
  expect([plan().files, count().unsure]).toEqual([[], 1]);
  move();
  expect(exists(FILE)).toBe(true);
});
test('a trace\'s file with another space\'s own note on it stays and is counted', () => {
  const file = 'ψ/memory/learnings/2026-12-05_trace-moss.md';
  oldTrace('moss', 'relic', [file], { writes: file });
  seed({ id: 'open-guide', sourceFile: file, createdBy: 'oracle_learn', content: 'a guide of default' });
  expect([plan().files, count().unsure]).toEqual([[], 1]);
  move();
  expect(exists(file)).toBe(true);
});
test('a note older than the trace that is said to have made it is not handed over', () => {
  oldTrace('a', 'relic', [], { createdAt: 1000 + H }); dist('learning_2026-12-02_dist', true);
  expect(plan().distilled).toEqual({ give: [], unsure: ['learning_2026-12-02_dist'] });
});

test('the copy is not what the file is: the move stops before a row changes', () => {
  oldNote(ID, 'the mossgate words\n');
  expect(() => move((step, file) => { if (step === 'copy') write(file!.to, 'something else got there first\n'); })).toThrow('A copy does not match its file');
  expect([sourceOf(ID), read(FILE)]).toEqual([FILE, 'the mossgate words\n']);
});
test('the copy is gone while the old file waits: the waiting one is the only text there is, and becomes the note', () => {
  const to = 'ψ/tenants/relic/memory/learnings/2026-12-03_abc.md', held = heldPath(repoRoot, to);
  fs.mkdirSync(path.dirname(path.join(repoRoot, to)), { recursive: true }); fs.writeFileSync(held, 'the only text\n');
  settleHeld(repoRoot, { from: FILE, to, sha256: 'x' });
  expect([read(to), fs.existsSync(held)]).toEqual(['the only text\n', false]);
});
test('a vector store that cannot be read is not "finished", also when nothing is written down', async () => {
  const broken = path.join(root, 'broken-vectors.db');
  fs.writeFileSync(broken, 'this is no database, though it is long enough to be looked at as one. '.repeat(40));
  expect(await removeVectors(dbPath, repoRoot, { sqliteVec: [broken], lance: [] } as never, 'the same command')).toBe(1);
});
test('counted: a private note whose file is not on disk; it may lie there under another name, written anew', () => {
  oldNote(ID, 'the mossgate words\n');
  fs.unlinkSync(path.join(repoRoot, FILE));
  expect(count()).toMatchObject({ missing: 1 });
  expect(left()).toMatchObject({ files: 0, unsure: 1 });
});
