// The keys must come close together: a pause longer than KEY_GAP_MS starts over.
import { expect, test } from 'bun:test';
import { KEY_GAP_MS, START, stepSequence } from '../sequence';

test('a slow pause in the middle resets the sequence', () => {
  let s = stepSequence(START, 'ArrowUp', 1000).state;
  s = stepSequence(s, 'ArrowUp', 1100).state;
  s = stepSequence(s, 'ArrowDown', 1100 + KEY_GAP_MS + 1).state;
  expect(stepSequence(s, 'ArrowDown', 1100 + KEY_GAP_MS + 50).matched).toBe(false);
});
