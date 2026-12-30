// ↑ ↑ ↓ ↓ completes the mode shortcut; anything else does not.
import { expect, test } from 'bun:test';
import { START, stepSequence, type SeqState } from '../sequence';

const run = (keys: string[], gap = 100) => {
  let state: SeqState = START; let hits = 0; let now = 1000;
  for (const key of keys) { const step = stepSequence(state, key, (now += gap)); state = step.state; if (step.matched) hits++; }
  return hits;
};

test('up up down down matches once', () => {
  expect(run(['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'])).toBe(1);
});

test('a third up in the middle still counts (up up up down down)', () => {
  expect(run(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'])).toBe(1);
});

test('wrong orders do not match', () => {
  expect(run(['ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown'])).toBe(0);
  expect(run(['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp'])).toBe(0);
  expect(run(['ArrowUp', 'ArrowUp', 'ArrowDown', 'a', 'ArrowDown'])).toBe(0);
});

test('twice in a row flips twice', () => {
  expect(run(['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'])).toBe(2);
});
