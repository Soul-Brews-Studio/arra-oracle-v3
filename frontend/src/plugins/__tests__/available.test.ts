/** The filter row's helpers: the values some plugin provides, and the plugins that provide a picked one. */
import { expect, test } from 'bun:test';
import { emptyMessage, providesValues, withProvides, type AvailableAnswer, type AvailableIndex } from '../available';

const list = [
  { name: 'a', provides: ['page', 'mcp'] },
  { name: 'b', provides: ['embedder'] },
  { name: 'c', provides: [] as string[] },
];

test('values are unique and sorted', () => {
  expect(providesValues(list)).toEqual(['embedder', 'mcp', 'page']);
  expect(providesValues([{}, { provides: ['x', 'x'] }])).toEqual(['x']);
});

test('a picked value keeps the plugins that provide it; nothing picked keeps all', () => {
  expect(withProvides(list, 'mcp').map((p) => p.name)).toEqual(['a']);
  expect(withProvides(list, 'teleport')).toEqual([]);
  expect(withProvides(list, null)).toHaveLength(3);
});

const index = (from: AvailableIndex['from'], count: number): AvailableIndex => ({ name: 'x', url: 'https://x.example/i.json', source: 'file', from, count, private: false });
const answer = (patch: Partial<AvailableAnswer>): AvailableAnswer => ({ plugins: [], warnings: [], ...patch });

test('the empty state tells all-installed, empty and unfetchable apart', () => {
  expect(emptyMessage(answer({ indexes: [index('cache', 3)], listed: 3 }))).toBe('All 3 plugins in the index are already installed.');
  expect(emptyMessage(answer({ indexes: [index('network', 1)], listed: 1 }))).toBe('All 1 plugin in the index is already installed.');
  expect(emptyMessage(answer({ indexes: [index('network', 2), index('network', 1)], listed: 3 }))).toBe('All 3 plugins in the indexes are already installed.');
  expect(emptyMessage(answer({ indexes: [index('network', 0)], listed: 0 }))).toBe('The index is empty.');
  expect(emptyMessage(answer({ indexes: [index('none', 0)], listed: 0, warnings: ['HTTP 404'] }))).toBe('The index could not be fetched: HTTP 404');
  expect(emptyMessage(answer({ warnings: ['the server could not be reached'] }))).toBe('The index could not be fetched: the server could not be reached');
  expect(emptyMessage(answer({ indexes: [] }))).toBe('No plugin index is set up. Add one above.');
});

test('a list that only the provides filter emptied says so', () => {
  expect(emptyMessage(answer({ plugins: [{ name: 'a', repo: 'o/a', provides: [], description: '', installed: false, source: 'o/a', index: 'x' }], indexes: [index('network', 1)], listed: 1 })))
    .toBe('No available plugin provides that.');
});
