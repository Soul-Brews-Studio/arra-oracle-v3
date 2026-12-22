// #3456: a command that deletes does not guess: every unknown or half-typed argument is an error.
import { expect, test } from 'bun:test';
import { parseNotesArgs } from '@/cli/notes/args.ts';

test('what is refused', () => {
  const bad = [[], ['wipe'], ['clean', '--space', 'blue'], ['clean', 'a'], ['clean', '--aply'], ['empty-space', '--space'], ['empty-space', '--space', '--apply'],
    ['empty-space', '--space', 'blue', 'a'], ['remove', 'a'], ['remove', '--space', 'blue'], ['reclaim', '--backup', 'f'], ['clean', '--apply'], ['clean', '--confirm', 'x'], ['remove', 'a', '--space', 'blue', '--apply', '--backup', 'f']];
  for (const args of bad) expect(() => parseNotesArgs(args)).toThrow();
});

test('an argument it does not know is not repeated: it may be a note id', () => {
  for (const args of [['clean', 'some-note'], ['strip-snippets', '--some-note'], ['reclaim', 'some-note']]) {
    let said = '';
    try { parseNotesArgs(args); } catch (error) { said = (error as Error).message; }
    expect(said).toContain('usage: notes');
    expect(said).not.toContain('some-note');
  }
});

test('what is read', () => {
  expect(parseNotesArgs(['remove', 'a', '--space', 'blue', 'b', 'a', '--apply', '--backup', 'f', '--confirm', 'blue']))
    .toEqual({ command: 'remove', apply: true, backup: 'f', space: 'blue', confirm: 'blue', ids: ['a', 'b'] });
});
