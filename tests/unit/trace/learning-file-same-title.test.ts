// A trace learning file: two learnings on one day whose text starts the same way are two files. The second never
// replaces the first, in one space or across spaces.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { notes, processLearnings, read } from './_learning-file-kit.ts';

const START = 'the same fifty characters start both of these trace learnings, then';

test('the second learning with the same start gets its own file', () => {
  const [first] = runWithTenant('cedar', () => processLearnings([`${START} cedar keeps this body`], null, 'q'));
  const [second] = runWithTenant('maple', () => processLearnings([`${START} maple writes another`], null, 'q'));
  const [third] = processLearnings([`${START} and a third`], null, 'q');
  expect(new Set([first, second, third]).size).toBe(3);
  expect(notes().length).toBe(3);
  expect(read(first)).toContain('cedar keeps this body');
  expect(read(second)).toContain('maple writes another');
  expect(second).toBe(first.replace(/\.md$/, '-2.md'));
});
