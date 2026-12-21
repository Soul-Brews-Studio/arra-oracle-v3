/** #3369: the list nests children under their parent's tree via parentTraceId. */
import { expect, test } from 'bun:test';
import { summary } from './kit';
import { flattenToRoots } from '../tree';

const ids = (nodes: ReturnType<typeof flattenToRoots>) => nodes.map((n) => [n.root.traceId, n.children.map((c) => c.traceId)]);

test('a grandchild is under the root, newest first order kept', () => {
  const rows = [summary('grand', { parentTraceId: 'child' }), summary('child', { parentTraceId: 'root' }), summary('root')];
  expect(ids(flattenToRoots(rows))).toEqual([['root', ['grand', 'child']]]);
});

test('an orphan (its parent is not listed) stays a root; rows with no parent are roots', () => {
  const rows = [summary('orphan', { parentTraceId: 'gone' }), summary('a'), summary('b', { parentTraceId: null })];
  expect(ids(flattenToRoots(rows))).toEqual([['orphan', []], ['a', []], ['b', []]]);
});

test('a parent cycle does not hang', () => {
  expect(flattenToRoots([summary('x', { parentTraceId: 'y' }), summary('y', { parentTraceId: 'x' })]).length).toBeGreaterThan(0);
});
