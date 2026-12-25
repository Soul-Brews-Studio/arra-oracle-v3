// The Settings card keeps the shortcut text and sound switch only; the mode switch lives in the header (Nat 2026-12-21).
import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { draw } from './mode-kit';
import { setStudioMode } from '@ui-oracle/shared-ui';
import { StudioModeCard } from '../StudioModeCard';

afterAll(() => setStudioMode('advanced'));

test('the card no longer renders mode buttons; it points at the header switch', () => {
  for (const m of ['oracle', 'advanced'] as const) {
    setStudioMode(m);
    const html = draw(<StudioModeCard />);
    expect(html).not.toContain('role="radio"');
    expect(html).not.toContain('radiogroup');
    expect(html).toContain('switch at the top right');
  }
});

test('the Settings page draws it (through DisplayCards)', () => {
  expect(readFileSync(join(import.meta.dir, '..', '..', 'pages', 'Settings.tsx'), 'utf8')).toContain('<DisplayCards />');
  expect(readFileSync(join(import.meta.dir, '..', 'DisplayCards.tsx'), 'utf8')).toContain('<StudioModeCard />');
});
