// The footer beside the machine chip (and the top bar's extras): Oracle mode keeps the Advanced switch and drops the counters and the
// Settings link; Advanced has all of them. Both layouts draw StudioExtras, so the switch is in both.
import { afterAll, expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { setStudioMode } from '@ui-oracle/shared-ui';
import { AuthProvider } from '../../contexts/AuthContext';
import { StudioExtras } from '../Header';

afterAll(() => setStudioMode('advanced'));

const extras = () => draw(<AuthProvider><StudioExtras theme={false} /></AuthProvider>);

test('Oracle mode: the switch is there, the Settings link and the session counters are not', () => {
  setStudioMode('oracle');
  const markup = extras();
  expect(markup).toContain('data-studio-mode-toggle');
  expect(markup).not.toContain('href="/settings"');
  expect(markup).not.toMatch(/>\d+s<\/span>/);
});

test('Advanced: the switch, the counters and the Settings link', () => {
  setStudioMode('advanced');
  const markup = extras();
  expect(markup).toContain('data-studio-mode-toggle');
  expect(markup).toContain('href="/settings"');
  expect(markup).toMatch(/>\d+s<\/span>/);
});
