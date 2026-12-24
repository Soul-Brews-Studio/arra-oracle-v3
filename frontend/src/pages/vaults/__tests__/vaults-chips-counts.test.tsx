// The filter chips carry their counts: All, Mostly clones (> 50%), Clean (none from clones), Not indexed yet (no documents, has notes).
import { expect, test } from 'bun:test';
import { chipCounts, filterVaults } from '../model';
import { VAULTS, drawVaults } from './kit';

test('chip counts', () => {
  expect(chipCounts(VAULTS)).toEqual({ all: 4, mostly: 1, clean: 1, notIndexed: 1 });
});

test('a chip filters to its vaults', () => {
  expect(filterVaults(VAULTS, 'mostly').map((v) => v.project)).toEqual(['github.com/acme/noisy-oracle']);
  expect(filterVaults(VAULTS, 'notIndexed').map((v) => v.project)).toEqual(['github.com/acme/fresh-oracle']);
});

test('the chips are drawn with their counts, the active one selected', () => {
  const html = drawVaults({ chip: 'mostly' });
  for (const [chip, label, n] of [['all', 'All', 4], ['mostly', 'Mostly clones', 1], ['clean', 'Clean', 1], ['notIndexed', 'Not indexed yet', 1]] as const) {
    expect(new RegExp(`aria-selected="${chip === 'mostly'}"[^>]*data-chip="${chip}"[^>]*>${label} <span[^>]*>${n}<`).test(html)).toBe(true);
  }
});
