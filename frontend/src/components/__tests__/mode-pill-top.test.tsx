// The small Oracle | Advanced switch is back at the top (Nat 2026-12-21): in the header's extras and in the sidebar layout's
// top-right corner, never twice; nothing after it changes with the mode, so it never moves when flipped.
import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { draw } from './mode-kit';
import { setStudioMode } from '@ui-oracle/shared-ui';
import { AuthProvider } from '../../contexts/AuthContext';
import { StudioExtras } from '../Header';
import { ModePill } from '../ModePill';

afterAll(() => setStudioMode('advanced'));
const extras = (modePill = true) => draw(<AuthProvider><StudioExtras theme={false} modePill={modePill} /></AuthProvider>);

test('the pill shows both words and checks the current mode', () => {
  setStudioMode('oracle');
  expect(draw(<ModePill />)).toMatch(/aria-checked="true"[^>]*>Oracle</);
  setStudioMode('advanced');
  expect(draw(<ModePill />)).toMatch(/aria-checked="true"[^>]*>Advanced</);
});

test('header extras: the pill is there in both modes and nothing after it changes', () => {
  const tail = () => { const m = extras(); const at = m.indexOf('data-mode-pill'); expect(at).toBeGreaterThan(-1); return m.slice(m.indexOf('</div>', at)); };
  setStudioMode('oracle'); const oracle = tail();
  setStudioMode('advanced'); expect(tail()).toBe(oracle);
});

test('the sidebar footer leaves it out; the top-right corner has it, before the theme button', () => {
  expect(extras(false)).not.toContain('data-mode-pill');
  const shell = readFileSync(join(import.meta.dir, '..', 'StudioShell.tsx'), 'utf8');
  expect(shell).toContain('<SidebarPins /><ModePill /><ThemeToggle />');
  expect(shell).toContain('<StudioExtras theme={false} modePill={false} />');
});
