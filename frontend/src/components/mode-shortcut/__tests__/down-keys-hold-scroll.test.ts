// After ↑ ↑ the ↓ ↓ keys are held back from scrolling the page; the ↑ keys and unrelated keys still scroll.
import { expect, test } from 'bun:test';
import { START, holdsScroll, stepSequence, type SeqState } from '../sequence';

const press = (state: SeqState, key: string, now: number) => { const step = stepSequence(state, key, now); return { step, hold: holdsScroll(state, step) }; };

test('↑ ↑ scroll; the ↓ ↓ that follow do not', () => {
  const a = press(START, 'ArrowUp', 1000); expect(a.hold).toBe(false);
  const b = press(a.step.state, 'ArrowUp', 1100); expect(b.hold).toBe(false);
  const c = press(b.step.state, 'ArrowDown', 1200); expect(c.hold).toBe(true);
  const d = press(c.step.state, 'ArrowDown', 1300); expect(d.hold).toBe(true); expect(d.step.matched).toBe(true);
});

test('a lone ↓ scrolls as usual', () => {
  expect(press(START, 'ArrowDown', 1000).hold).toBe(false);
});

test('ModeShortcut ignores a held key (auto-repeat)', async () => {
  const src = await Bun.file(new URL('../ModeShortcut.tsx', import.meta.url)).text();
  expect(src).toContain('e.repeat ||');
  expect(src).toMatch(/if \(holdsScroll\(seqMode\.current, m\)[^)]*\)+ e\.preventDefault\(\);/);
});
