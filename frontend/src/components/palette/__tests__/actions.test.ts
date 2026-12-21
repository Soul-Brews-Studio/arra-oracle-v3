// ⌘K actions: flip Oracle ↔ Advanced and sidebar ↔ header; the label names the target and the arrow shortcut; typing filters them.
import { expect, test } from 'bun:test';
import { isAction, paletteActions } from '../actions';

const t = (k: string) => ({ 'palette.actions': 'Actions', 'palette.toAdvanced': 'Switch to Advanced', 'palette.toOracle': 'Switch to Oracle mode', 'palette.toHeader': 'Menu across the top', 'palette.toSidebar': 'Menu in the sidebar' } as Record<string, string>)[k] ?? k;

test('labels follow the current state', () => {
  expect(paletteActions('', 'oracle', 'sidebar', t).map((a) => a.label)).toEqual(['Switch to Advanced  (↑ ↑ ↓ ↓)', 'Menu across the top  (← → ← →)']);
  expect(paletteActions('', 'advanced', 'header', t).map((a) => a.label)).toEqual(['Switch to Oracle mode  (↑ ↑ ↓ ↓)', 'Menu in the sidebar  (← → ← →)']);
});

test('typing filters the actions; rows are actions, not pages', () => {
  expect(paletteActions('advanced', 'oracle', 'sidebar', t).map((a) => a.path)).toEqual(['#mode']);
  expect(paletteActions('zzz', 'oracle', 'sidebar', t)).toEqual([]);
  expect(isAction('#mode') && isAction('#layout') && !isAction('/settings')).toBe(true);
});

test('the palette runs an action instead of navigating to it', async () => {
  const src = await Bun.file(new URL('../../CommandPalette.tsx', import.meta.url)).text();
  expect(src).toContain('if (isAction(path))');
  expect(src).toContain('onPick={pick}');
});
