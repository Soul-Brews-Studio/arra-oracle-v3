// ← → ← → completes the layout shortcut (switches the menu between the sidebar and the top bar); a stray ← in front still counts; ↑ ↑ ↓ ↓ does not.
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

test('ModeShortcut switches sidebar <-> top bar on it, and never folds to the icon rail (Nat 2026-12-22)', async () => {
  const src = await Bun.file(new URL('../ModeShortcut.tsx', import.meta.url)).text();
  expect(src).toContain("const opens = curLayout !== 'sidebar';");
  expect(src).toContain("if (opens) { setLayout('sidebar');");
  expect(src).toContain("else setLayout('header');");
  // the only toggle-collapsed left unfolds a rail on the way back to the sidebar; it never folds an open one
  expect(src.match(/toggle-collapsed/g)?.length).toBe(1);
  expect(src).toContain("if (curFolded) sidebar({ type: 'toggle-collapsed' })");
});
