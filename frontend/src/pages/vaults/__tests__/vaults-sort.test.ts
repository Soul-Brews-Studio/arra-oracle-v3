// Clicking a column header sorts by it; clicking again flips; the default is indexed, biggest first.
import { expect, test } from 'bun:test';
import { DEFAULT_SORT, nextSort, sortVaults } from '../model';
import { VAULTS } from './kit';

const names = (sort: Parameters<typeof sortVaults>[1]) => sortVaults(VAULTS, sort).map((v) => v.project.split('/')[2]);

test('default: indexed, biggest first', () => {
  expect(names(DEFAULT_SORT)).toEqual(['noisy-oracle', 'mixed-oracle', 'clean-oracle', 'fresh-oracle']);
});

test('a new column starts descending, the same column flips, the name starts ascending', () => {
  expect(nextSort(DEFAULT_SORT, 'files')).toEqual({ key: 'files', dir: 'desc' });
  expect(nextSort(DEFAULT_SORT, 'indexed')).toEqual({ key: 'indexed', dir: 'asc' });
  expect(nextSort(DEFAULT_SORT, 'project')).toEqual({ key: 'project', dir: 'asc' });
});

test('by share from clones, then by name', () => {
  expect(names({ key: 'share', dir: 'desc' })[0]).toBe('noisy-oracle');
  expect(names({ key: 'project', dir: 'asc' })).toEqual(['clean-oracle', 'fresh-oracle', 'mixed-oracle', 'noisy-oracle']);
});
