// The Advanced switch (Nat 2026-12-21): a labelled switch, off in Oracle mode and on in Advanced, in English and Thai.
import { afterAll, expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { StudioModeToggle, setLocale, setStudioMode } from '@ui-oracle/shared-ui';

afterAll(() => { setLocale('en'); setStudioMode('advanced'); });

test('Oracle mode: the switch is labelled Advanced and is off', () => {
  setStudioMode('oracle');
  const markup = draw(<StudioModeToggle />);
  expect(markup).toContain('>Advanced<');
  expect(markup).toContain('role="switch"');
  expect(markup).not.toContain('checked');
});

test('Advanced: the same switch is on', () => {
  setStudioMode('advanced');
  expect(draw(<StudioModeToggle />)).toContain('checked');
});

test('the Thai label is โหมดขั้นสูง', () => {
  setLocale('th');
  expect(draw(<StudioModeToggle />)).toContain('>โหมดขั้นสูง<');
});
