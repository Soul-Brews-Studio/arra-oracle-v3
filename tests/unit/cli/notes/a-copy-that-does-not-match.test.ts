// The two moments of a move in which a text could be lost: the old file lies on another disk, so it is copied and then removed, and somebody edits it in
// between; and a copy that is not what was read. Nothing is removed before it was compared.
import { beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, exists, fileOf, filesWith, longText, move, oldNote, plan, read, repoRoot, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { heldPath } from '@/cli/notes/journal.ts';
import { signed } from '@/indexer/note-head.ts';

const A = 'learning_2026-12-01_alder', B = 'learning_2026-12-02_birch', words = (id: string) => `# Note\n\n${longText(id.slice(-5))}\n`;
beforeEach(() => { clear(); for (const id of [A, B]) oldNote(id, words(id)); });

/** The disk refuses to rename the old file of A, and somebody writes `text` the moment its copy is there. */
function onAnotherDisk<T>(run: () => T, text?: string): T {
  const rename = fs.renameSync, old = path.join(repoRoot, fileOf(A)), held = heldPath(repoRoot, plan().files.find(({ from }) => from === fileOf(A))!.to);
  let typed = text === undefined;
  const spy = spyOn(fs, 'renameSync').mockImplementation(((from: string, to: string) => {
    if (from === old) throw Object.assign(new Error('another disk'), { code: 'EXDEV' });
    rename(from, to);
    if (to === held && !typed) { typed = true; fs.writeFileSync(old, text!); }
  }) as never);
  try { const out = run(); expect(typed).toBe(true); return out; } finally { spy.mockRestore(); }
}

test('on another disk the old file is copied, compared, and goes', () => {
  expect(onAnotherDisk(() => move())).toMatchObject({ moved: 2, edited: 0, left: 0 });
  expect([exists(fileOf(A)), read(sourceOf(A)!)]).toEqual([false, signed(words(A), 'relic')]);
});

test.each([['with its id in it, it is kept beside the copy', `---\narra_id: ${A}\n---\n\n`, false], ['without one, it stays where it is', '', true]])('an edit between the copy and the removal: %s', (_, head, stays) => {
  const edited = `${head}${words(A)}typed just now\n`;
  expect(onAnotherDisk(() => move(), edited)).toMatchObject({ moved: 2, edited: stays ? 0 : 1, left: stays ? 1 : 0 });
  expect([exists(fileOf(A)), filesWith('typed just now').length]).toEqual([stays, 1]);
  expect(read(sourceOf(A)!)).toBe(signed(words(A), 'relic'));
});

test('a copy that is not what was read: the run stops, the note is where its row says, and the next run keeps both texts', () => {
  expect(() => move((step, file) => { if (step === 'copy' && file?.from === fileOf(A)) write(file.to, 'somebody was quicker\n'); })).toThrow('A copy does not match its file');
  expect([sourceOf(A), read(fileOf(A))]).toEqual([fileOf(A), words(A)]);
  expect(move().moved).toBe(2);
  expect([read(sourceOf(A)!), filesWith('somebody was quicker').length, exists(fileOf(A))]).toEqual([signed(words(A), 'relic'), 1, false]);
});
