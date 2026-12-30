// The Advanced on/off switch is back at the top (Nat 2026-12-21): in the header's extras and in the sidebar layout's
// top-right corner, never twice; nothing after it changes with the mode, so it never moves when flipped.
import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { draw } from './mode-kit';
import { getStudioMode, setStudioMode } from '@ui-oracle/shared-ui';
import { AuthProvider } from '../../contexts/AuthContext';
import { StudioExtras } from '../Header';
import { ModePill, modeOf } from '../ModePill';

afterAll(() => setStudioMode('advanced'));
const extras = (modePill = true) => draw(<AuthProvider><StudioExtras theme={false} modePill={modePill} /></AuthProvider>);

test('the switch is one checkbox role=switch, aria-checked follows the mode', () => {
  setStudioMode('oracle');
  const off = draw(<ModePill />);
  expect(off).toMatch(/role="switch" aria-checked="false"/);
  expect(off).not.toMatch(/ checked=""/);
  expect(off).not.toContain('radio');
  setStudioMode('advanced');
  expect(draw(<ModePill />)).toMatch(/role="switch" aria-checked="true"/);
  expect(draw(<ModePill />)).toMatch(/ checked=""/);
});

test('toggling flips the mode and persists it to localStorage', () => {
  setStudioMode('oracle');
  setStudioMode(modeOf(true));
  expect(localStorage.getItem('arra:studio-mode')).toBe('advanced');
  expect(getStudioMode()).toBe('advanced');
  setStudioMode(modeOf(false));
  expect(localStorage.getItem('arra:studio-mode')).toBe('oracle');
  expect(draw(<ModePill />)).toMatch(/aria-checked="false"/);
});

test('header extras: the switch is there in both modes and nothing after it changes', () => {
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
