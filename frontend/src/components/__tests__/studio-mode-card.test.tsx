// The Oracle / Advanced choice is a card on the Settings page (Nat 2026-12-21), a radiogroup that shows the current mode.
import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { draw } from './mode-kit';
import { setStudioMode } from '@ui-oracle/shared-ui';
import { StudioModeCard } from '../StudioModeCard';

afterAll(() => setStudioMode('advanced'));

test('the card marks the current mode', () => {
  setStudioMode('oracle');
  expect(draw(<StudioModeCard />)).toMatch(/role="radio" aria-checked="true"[^>]*>Oracle</);
  setStudioMode('advanced');
  expect(draw(<StudioModeCard />)).toMatch(/role="radio" aria-checked="true"[^>]*>Advanced</);
});

test('the Settings page draws it (through DisplayCards)', () => {
  expect(readFileSync(join(import.meta.dir, '..', '..', 'pages', 'Settings.tsx'), 'utf8')).toContain('<DisplayCards />');
  expect(readFileSync(join(import.meta.dir, '..', 'DisplayCards.tsx'), 'utf8')).toContain('<StudioModeCard />');
});
