/** The filter row's helpers: the values some plugin provides, and the plugins that provide a picked one. */
import { expect, test } from 'bun:test';
import { providesValues, withProvides } from '../available';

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
