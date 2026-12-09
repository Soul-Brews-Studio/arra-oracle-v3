/** Paper D2: the share bar shows each tier's part of all notes, largest first, only tiers that have notes. */
import { expect, test } from 'bun:test';
import { pctLabel, shares } from '../tierColor';

const rows = [
  { key: 'resonance', label: 'Resonance', color: '#b8860b', count: 0 },
  { key: 'learning', label: 'Learning', color: '#3b6fb6', count: 483223 },
  { key: 'retro', label: 'Retro', color: '#7a5ca8', count: 33005 },
  { key: 'shared', label: 'Shared', color: '#2F8F5B', count: 1 },
];

test('empty tiers are left out and the rest are ordered by size', () => {
  expect(shares(rows).map((r) => r.key)).toEqual(['learning', 'retro', 'shared']);
});

test('percentages add up to 100 and read like the design', () => {
  const s = shares(rows);
  expect(Math.round(s.reduce((sum, r) => sum + r.pct, 0))).toBe(100);
  expect(pctLabel(s[0].pct)).toBe('94%');
  expect(pctLabel(s[1].pct)).toBe('6.4%');
  expect(pctLabel(s[2].pct)).toBe('<0.1%');
});

test('no notes at all: no bar', () => {
  expect(shares(rows.map((r) => ({ ...r, count: 0 })))).toEqual([]);
});
