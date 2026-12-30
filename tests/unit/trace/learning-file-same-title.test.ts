// A trace learning file: two learnings on one day whose text starts the same way are two files. The second never
// replaces the first, in one space or across spaces.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { notes, processLearnings, read } from './_learning-file-kit.ts';

const START = 'the same fifty characters start both of these trace learnings, then';

test('the second learning with the same start gets its own file', () => {
  const [first] = processLearnings([`${START} the first body`], null, 'q');
  const [second] = processLearnings([`${START} another body`], null, 'q');
  const [cedar] = runWithTenant('cedar', () => processLearnings([`${START} cedar keeps this body`], null, 'q'));
  const [maple] = runWithTenant('maple', () => processLearnings([`${START} maple writes another`], null, 'q'));
  expect(new Set([first, second, cedar, maple]).size).toBe(4);
  expect(notes().length).toBe(2); // a named space writes to its own folder
  expect(read(first)).toContain('the first body');
  expect(read(second)).toContain('another body');
  expect(read(cedar)).toContain('cedar keeps this body');
  expect(read(maple)).toContain('maple writes another');
  expect(second).toBe(first.replace(/\.md$/, '-2.md'));
});
