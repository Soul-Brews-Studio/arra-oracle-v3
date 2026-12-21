// The footer beside the machine chip (and the top bar's extras): no Oracle / Advanced switch here any more (it lives on the
// Settings page, Nat 2026-12-21). Oracle mode drops the counters and the Settings link; Advanced has them.
import { afterAll, expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { setStudioMode } from '@ui-oracle/shared-ui';
import { AuthProvider } from '../../contexts/AuthContext';
import { StudioExtras } from '../Header';

afterAll(() => setStudioMode('advanced'));

const extras = () => draw(<AuthProvider><StudioExtras theme={false} /></AuthProvider>);

test('Oracle mode: no switch, no Settings link, no session counters', () => {
  setStudioMode('oracle');
  const markup = extras();
  expect(markup).not.toContain('role="switch"');
  expect(markup).not.toContain('href="/settings"');
  expect(markup).not.toMatch(/>\d+s<\/span>/);
});

test('Advanced: the counters and the Settings link, still no switch', () => {
  setStudioMode('advanced');
  const markup = extras();
  expect(markup).not.toContain('role="switch"');
  expect(markup).toContain('href="/settings"');
  expect(markup).toMatch(/>\d+s<\/span>/);
});
