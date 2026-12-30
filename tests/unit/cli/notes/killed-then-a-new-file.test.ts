// The move was killed, and before it runs again somebody writes a file under the old name. Finishing asks the text and the id, as
// the move itself does: the name alone takes nothing, and nothing is ever written over the private note.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, exists, fileOf, filesWith, move, oldNote, read, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { heldPath } from '@/cli/notes/journal.ts';
import { signed } from '@/indexer/note-head.ts';

const ID = 'learning_2026-12-03_mossgate', FILE = fileOf(ID), WORDS = 'the private mossgate words\n', BREAD = 'default hand-written bread recipe\n';
const MOVED = signed(WORDS, 'relic'); // the copy says whose it is
beforeEach(clear);
const killed = (at: string) => { oldNote(ID, WORDS); expect(() => move((step) => { if (step === at) throw new Error('killed'); })).toThrow('killed'); };

for (const at of ['override', 'remove']) for (const indexed of [false, true]) test(`killed at "${at}", ${indexed ? 'with' : 'without'} an index row: the new file stays, and the note keeps its words`, () => {
  killed(at);
  fs.unlinkSync(path.join(repoRoot, FILE)); write(FILE, BREAD);
  if (indexed) seed({ id: `${ID}_0`, sourceFile: FILE, createdBy: 'indexer', content: BREAD });
  for (let run = 0; run < 2; run += 1) {
    move();
    expect([read(FILE), read(sourceOf(ID)!)]).toEqual([BREAD, MOVED]);
    if (indexed) expect(sourceOf(`${ID}_0`)).toBe(FILE);
    expect(countPrivateLeft(dbMod.sqlite, repoRoot).unsure).toBeGreaterThan(0);
  }
});

test('the old file was edited after the kill and says by its id that it is the note: it goes, and lies beside the copy', () => {
  oldNote(ID, `---\narra_id: ${ID}\n---\n\n${WORDS}`);
  expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
  fs.appendFileSync(path.join(repoRoot, FILE), 'an edit by hand\n');
  expect(move()).toMatchObject({ edited: 1, left: 0 });
  expect([exists(FILE), read(sourceOf(ID)!).includes('an edit by hand')]).toEqual([false, false]);
  expect(filesWith('an edit by hand').map((file) => file.startsWith('tenants/relic/'))).toEqual([true]);
});

test('killed between the copy to the waiting place and the end of the old file (another disk): the old file goes; one with other bytes stays', () => {
  killed('remove');
  const held = heldPath(repoRoot, sourceOf(ID)!);
  fs.copyFileSync(path.join(repoRoot, FILE), held);
  move();
  expect([exists(FILE), fs.existsSync(held), read(sourceOf(ID)!)]).toEqual([false, false, MOVED]);
  clear(); killed('remove');
  const again = heldPath(repoRoot, sourceOf(ID)!);
  fs.copyFileSync(path.join(repoRoot, FILE), again); write(FILE, BREAD);
  move();
  expect(countPrivateLeft(dbMod.sqlite, repoRoot).unsure).toBe(1);
  expect([read(FILE), fs.existsSync(again), read(sourceOf(ID)!)]).toEqual([BREAD, false, MOVED]);
});
