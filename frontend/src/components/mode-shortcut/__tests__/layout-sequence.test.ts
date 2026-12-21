// ← → ← → completes the sidebar shortcut (opens or folds the sidebar); a stray ← in front still counts; ↑ ↑ ↓ ↓ does not.
import { expect, test } from 'bun:test';
import { LAYOUT_SEQUENCE, START, stepSequence, type SeqState } from '../sequence';

const run = (keys: string[]) => {
  let state: SeqState = START; let hits = 0; let now = 1000;
  for (const key of keys) { const step = stepSequence(state, key, (now += 100), LAYOUT_SEQUENCE); state = step.state; if (step.matched) hits++; }
  return hits;
};

test('left right left right matches', () => {
  expect(run(['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight'])).toBe(1);
});

test('a stray left in front still counts (← ← → ← →)', () => {
  expect(run(['ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight'])).toBe(1);
});

test('other orders do not', () => {
  expect(run(['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowLeft'])).toBe(0);
  expect(run(['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'])).toBe(0);
});

test('ModeShortcut folds or opens the sidebar on it (header layout: opens the sidebar)', async () => {
  const src = await Bun.file(new URL('../ModeShortcut.tsx', import.meta.url)).text();
  expect(src).toContain("sidebar({ type: 'toggle-collapsed' })");
  expect(src).toContain("if (curLayout !== 'sidebar') { setLayout('sidebar');");
  expect(src).not.toContain("setLayout(next)");
});
