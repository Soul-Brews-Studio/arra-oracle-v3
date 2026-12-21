// The Advanced switch must not move when flipped (Nat 2026-12-21; measured 164 px in the header, 36 px in the sidebar). What appears or
// goes with the mode (counters, Settings link) is drawn BEFORE the switch, so in both modes the markup from the switch to the end is the same.
import { afterAll, expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { setStudioMode } from '@ui-oracle/shared-ui';
import { AuthProvider } from '../../contexts/AuthContext';
import { StudioExtras } from '../Header';

afterAll(() => setStudioMode('advanced'));

const tail = (toggleRow: boolean) => {
  const markup = draw(<AuthProvider><StudioExtras theme={false} toggleRow={toggleRow} /></AuthProvider>);
  const at = markup.indexOf('data-studio-mode-toggle');
  expect(at).toBeGreaterThan(-1);
  // drop the switch's own checked state: only what follows it may not change
  return markup.slice(at).replace(/ checked=""/g, '');
};

for (const toggleRow of [false, true]) {
  test(`${toggleRow ? 'sidebar' : 'header'}: nothing after the switch changes with the mode`, () => {
    setStudioMode('oracle');
    const oracle = tail(toggleRow);
    setStudioMode('advanced');
    expect(tail(toggleRow)).toBe(oracle);
  });
}

test('sidebar: the switch sits on its own full-width row', () => {
  setStudioMode('advanced');
  expect(draw(<AuthProvider><StudioExtras theme={false} toggleRow /></AuthProvider>)).toMatch(/class="basis-full" data-studio-mode-row/);
});
